"""Test navigateur de bout en bout (viewport iPhone) pour la PWA.

Lance un serveur HTTP local puis joue une série complète dans Chromium :
accueil -> réglages -> question -> 2 erreurs (indice) -> bonnes réponses
-> résultat -> records -> sélecteur de tables. Sorties dans tests/screenshots/.
"""
import re
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PORT = 8137
BASE = f"http://127.0.0.1:{PORT}/"
SHOTS = ROOT / "tests" / "screenshots"
SHOTS.mkdir(parents=True, exist_ok=True)

errors = []


def wait_server():
    for _ in range(50):
        try:
            with urllib.request.urlopen(BASE, timeout=2) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.2)
    raise RuntimeError("Serveur local non démarré")


def tap_key(page, key):
    page.locator(f'#keypad button[data-key="{key}"]').click()
    page.wait_for_timeout(120)


def type_number(page, number):
    for ch in str(number):
        tap_key(page, ch)


def main():
    server = subprocess.Popen(
        [sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1"],
        cwd=str(ROOT), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    try:
        wait_server()
        with sync_playwright() as p:
            browser = p.chromium.launch()
            context = browser.new_context(
                viewport={"width": 390, "height": 844},
                is_mobile=True,
                has_touch=True,
                device_scale_factor=2,
                user_agent=(
                    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
                    "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 "
                    "Mobile/15E148 Safari/604.1"
                ),
            )
            page = context.new_page()
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append(str(e)))

            page.goto(BASE)
            page.wait_for_selector("#view-home.active")
            page.screenshot(path=str(SHOTS / "01-home.png"))
            print("ACCUEIL OK")

            # Réglages par défaut : Addition, Facile, 10, Classiques
            page.click("#btn-play")
            page.wait_for_selector("#view-setup.active")
            page.screenshot(path=str(SHOTS / "02-setup.png"))
            page.click("#btn-start")
            page.wait_for_selector("#view-game.active")
            page.wait_for_selector("#game-question")
            page.screenshot(path=str(SHOTS / "03-game.png"))
            print("JEU OK")

            def question_and_answer():
                text = page.text_content("#game-question").strip()
                m = re.match(r"^(\d+) \+ (\d+) = \?$", text)
                assert m, f"Question inattendue: {text!r}"
                return text, int(m.group(1)) + int(m.group(2))

            # 1re question : deux erreurs volontaires -> indice visible, on reste sur la question
            _, answer = question_and_answer()
            wrong = 99 if answer != 99 else 11
            for _ in range(2):
                type_number(page, wrong)
                tap_key(page, "validate")
                page.wait_for_timeout(650)
            progress = page.text_content("#game-progress")
            assert "Question 1 /" in progress, progress
            hint_visible = page.locator("#game-hint").is_visible()
            assert hint_visible, "Indice non visible après 2 erreurs"
            print("ERREUR + INDICE OK :", page.text_content("#game-hint").strip())
            page.screenshot(path=str(SHOTS / "04-hint.png"))

            # Série complète jusqu'au résultat
            for i in range(10):
                text, answer = question_and_answer()
                print(f"Q{i + 1}: {text} -> {answer}")
                type_number(page, answer)
                tap_key(page, "validate")
                page.wait_for_timeout(850)
                if page.locator("#view-result.active").count():
                    break
            page.wait_for_selector("#view-result.active", timeout=5000)
            assert page.locator("#result-record").is_visible()
            print("RESULTAT OK :", page.text_content("#result-time").strip(),
                  "|", page.text_content("#result-errors").strip())
            page.screenshot(path=str(SHOTS / "05-result.png"))

            # Records persistés (localStorage), rechargement inclus
            page.click("#btn-result-home")
            page.wait_for_selector("#view-home.active")
            page.click("#btn-records")
            page.wait_for_selector("#view-records.active")
            records_text = page.text_content("#records-list")
            assert "Addition" in records_text, records_text
            page.screenshot(path=str(SHOTS / "06-records.png"))
            page.reload()
            page.wait_for_selector("#view-home.active")
            print("RECORDS PERSISTES OK")

            # Sélecteur de tables (mode Multiplication)
            page.click("#btn-play")
            page.wait_for_selector("#view-setup.active")
            page.click('button[data-group="operation"][data-value="MUL"]')
            page.wait_for_timeout(300)
            assert page.locator("#tables-section").is_visible()
            chips = page.locator("#tables-grid .table-chip").count()
            assert chips == 9, chips
            page.locator("#tables-section").scroll_into_view_if_needed()
            page.screenshot(path=str(SHOTS / "07-tables.png"))
            print("TABLES OK :", page.text_content("#tables-summary").strip())

            # Manifest + service worker
            manifest = page.evaluate("fetch('manifest.webmanifest').then(r => r.json())")
            assert manifest["display"] == "standalone", manifest
            sw_ready = page.evaluate(
                "navigator.serviceWorker ? navigator.serviceWorker.ready.then(() => true).catch(() => false) : false"
            )
            print("MANIFEST OK, SERVICE WORKER:", sw_ready)

            browser.close()
        if errors:
            print("ERREURS CONSOLE/PAGE:", errors)
            raise SystemExit(1)
        print("E2E OK")
    finally:
        server.terminate()


if __name__ == "__main__":
    main()
