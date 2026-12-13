/* Application web — snapshot autonome de Calcul Mental Chrono.
   Aucune dépendance au projet Android : mise à jour uniquement sur demande. */
(function () {
  'use strict';

  var L = window.CalcLogic;
  var STORAGE_KEY = 'calcMentalWebV1';

  var BADGES = [
    { id: 'first_series', label: 'Première série', description: 'Terminer une première série' },
    { id: 'perfect', label: 'Sans faute', description: 'Terminer une série sans aucune erreur' },
    { id: 'first_record', label: 'Premier record', description: 'Battre un premier record' },
    { id: 'lightning', label: 'Éclair', description: 'Obtenir 3 étoiles sur une série' },
    { id: 'explorer', label: 'Explorateur', description: 'Terminer une série dans les 4 opérations' },
    { id: 'table_master', label: 'Maître des tables', description: 'Travailler toutes les tables de 2 à 9' },
    { id: 'ten_series', label: 'Dix séries', description: 'Terminer 10 séries' },
    { id: 'twenty_series', label: 'Vingt séries', description: 'Terminer 20 séries' },
    { id: 'expert_perfect', label: 'Expert sans faute', description: 'Série parfaite en niveau Expert' },
    { id: 'hole_explorer', label: 'Chasseur de trous', description: 'Terminer une série avec des questions à trou' }
  ];

  var ENCOURAGEMENTS = ['Bravo !', 'Super !', 'Exact !', 'Très bien !', 'Tu assures !'];
  var RETRY = ['Essaie encore !', 'Pas tout à fait, réessaie.', 'Encore un petit effort !'];

  function $(sel) { return document.querySelector(sel); }
  function $$(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---------- État ----------
  function defaultState() {
    return {
      profiles: [{ id: 'p1', name: 'Mon enfant', avatar: 0 }],
      currentId: 'p1',
      sound: true,
      vibration: true,
      records: {},
      history: [],
      badges: {},
      seriesCount: {},
      opsDone: {},
      tablesDone: {},
      threeStar: {},
      tableStats: {}
    };
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      var parsed = JSON.parse(raw);
      var d = defaultState();
      Object.keys(d).forEach(function (k) { if (!(k in parsed)) parsed[k] = d[k]; });
      if (!parsed.profiles || parsed.profiles.length === 0) parsed.profiles = d.profiles;
      return parsed;
    } catch (e) { return defaultState(); }
  }

  var state = loadState();

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* stockage plein/indisponible */ }
  }

  function currentProfile() {
    for (var i = 0; i < state.profiles.length; i++) {
      if (state.profiles[i].id === state.currentId) return state.profiles[i];
    }
    return state.profiles[0];
  }

  function ensureProfileData(pid) {
    if (!state.badges[pid]) state.badges[pid] = [];
    if (!state.seriesCount[pid]) state.seriesCount[pid] = 0;
    if (!state.opsDone[pid]) state.opsDone[pid] = [];
    if (!state.tablesDone[pid]) state.tablesDone[pid] = [];
    if (!state.threeStar[pid]) state.threeStar[pid] = {};
    if (!state.tableStats[pid]) {
      state.tableStats[pid] = {};
      for (var t = 2; t <= 10; t++) state.tableStats[pid][t] = { table: t, presentations: 0, errors: 0, firstTry: 0 };
    }
  }

  // ---------- Sons (Web Audio, aucun fichier) ----------
  var audioCtx = null;
  function tone(freq, durationMs, delayMs, type) {
    if (!state.sound) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var t0 = audioCtx.currentTime + (delayMs || 0) / 1000;
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      osc.type = type || 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.12, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + durationMs / 1000);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(t0); osc.stop(t0 + durationMs / 1000 + 0.02);
    } catch (e) { /* audio optionnel */ }
  }
  function soundPop() { tone(620, 50, 0, 'triangle'); }
  function soundCorrect() { tone(660, 90, 0); tone(880, 110, 70); }
  function soundError() { tone(185, 160, 0, 'triangle'); }
  function soundSuccess() { [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 130, i * 85); }); }
  function vibrate(ms) {
    if (state.vibration && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) {} }
  }
  function tap() { soundPop(); vibrate(20); }

  // ---------- Navigation ----------
  function showView(name) {
    $$('.view').forEach(function (v) { v.classList.remove('active'); });
    var el = document.getElementById('view-' + name);
    if (el) el.classList.add('active');
    window.scrollTo(0, 0);
  }

  function avatarHTML(profile, small) {
    var cls = small ? 'small' : '';
    if (profile.avatar === 0) return '<img class="avatar-img ' + cls + '" src="assets/avatar_tom.jpg" alt="Avatar de ' + esc(profile.name) + '">';
    if (profile.avatar === 1) return '<img class="avatar-img ' + cls + '" src="assets/avatar_lea.jpg" alt="Avatar de ' + esc(profile.name) + '">';
    if (profile.avatar === 2) return '<span class="avatar-symbol star ' + cls + '">★</span>';
    return '<span class="avatar-symbol heart ' + cls + '">♥</span>';
  }

  function configLabel(config) {
    var label = L.OPERATIONS[config.operation].label + ' · ' + L.LEVEL_LABELS[config.level] + ' · ' + config.count + ' questions';
    if (config.operation === 'MUL' || config.operation === 'MIXED') {
      label += ' · table(s) ' + config.tables.slice().sort(function (a, b) { return a - b; }).join(', ');
    }
    return label;
  }

  function tablesKey(config) {
    if (config.operation === 'ADD' || config.operation === 'SUB') return '-';
    var t = config.tables.slice().sort(function (a, b) { return a - b; }).join('-');
    return t || '-';
  }

  function recordKey(config) {
    var modeKey = config.mode === 'CLASSIC' ? 'classique' : (config.mode === 'HOLE' ? 'trou' : 'melange');
    return config.profileId + '|' + config.operation + '|' + config.level + '|' + tablesKey(config) + '|' + config.count + '|' + modeKey;
  }

  // ---------- Accueil ----------
  function threeStars(pid, op, level) {
    ensureProfileData(pid);
    return state.threeStar[pid][op + '|' + level] || 0;
  }

  function nextLevelSuggestion(pid) {
    var ops = ['ADD', 'SUB', 'MUL', 'MIXED'];
    for (var i = 0; i < ops.length; i++) {
      if (threeStars(pid, ops[i], 'EASY') >= 3) return { operation: ops[i], level: 'MEDIUM' };
      if (threeStars(pid, ops[i], 'MEDIUM') >= 3) return { operation: ops[i], level: 'EXPERT' };
    }
    return null;
  }

  function renderHome() {
    var pid = currentProfile().id;
    var wrap = $('#home-profiles');
    wrap.innerHTML = state.profiles.map(function (p) {
      var sel = p.id === pid ? ' selected' : '';
      return '<button class="profile-choice' + sel + '" data-profile="' + esc(p.id) + '">' +
        avatarHTML(p) + '<span class="pname">' + esc(p.name) + '</span></button>';
    }).join('');
    wrap.querySelectorAll('[data-profile]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.currentId = btn.getAttribute('data-profile');
        saveState(); tap(); renderHome();
      });
    });

    var suggestion = nextLevelSuggestion(pid);
    var card = $('#home-suggestion');
    if (suggestion) {
      card.classList.remove('hidden');
      $('#home-suggestion-text').textContent =
        'Tu as l’air prêt pour le niveau ' + L.LEVEL_LABELS[suggestion.level] + ' en ' + L.OPERATIONS[suggestion.operation].label + '.';
      $('#btn-suggestion').onclick = function () {
        tap();
        applyPreset({
          operation: suggestion.operation, level: suggestion.level,
          tables: (suggestion.operation === 'MUL' || suggestion.operation === 'MIXED') ? [2, 3, 4, 5, 10] : [],
          count: 10, mode: 'CLASSIC'
        });
        showView('setup');
      };
    } else {
      card.classList.add('hidden');
    }
  }

  // ---------- Réglages de série ----------
  var setup = { operation: 'ADD', level: 'EASY', tables: [2, 3, 4, 5, 10], count: 10, mode: 'CLASSIC' };

  var EXAMPLES = {
    ADD: { EASY: '7 + 5', MEDIUM: '27 + 15', EXPERT: '137 + 58' },
    SUB: { EASY: '14 − 6', MEDIUM: '52 − 18', EXPERT: '164 − 79' },
    MUL: { EASY: '7 × 3', MEDIUM: '7 × 8', EXPERT: '7 × 11' },
    MIXED: { EASY: '+, −, × doux', MEDIUM: '+, −, ×', EXPERT: 'Tout mélangé !' }
  };

  function applyPreset(preset) {
    setup = {
      operation: preset.operation || 'ADD',
      level: preset.level || 'EASY',
      tables: (preset.tables && preset.tables.length > 0) ? preset.tables.slice() : [2, 3, 4, 5, 10],
      count: preset.count || 10,
      mode: preset.mode || 'CLASSIC'
    };
    renderSetup();
  }

  function showTables() { return setup.operation === 'MUL' || setup.operation === 'MIXED'; }

  function renderSetup() {
    $$('.seg-btn').forEach(function (btn) {
      var group = btn.getAttribute('data-group');
      var value = btn.getAttribute('data-value');
      var current = group === 'count' ? String(setup.count) : setup[group];
      btn.classList.toggle('selected', String(current) === value);
    });
    $$('[data-example]').forEach(function (el) {
      el.textContent = EXAMPLES[setup.operation][el.getAttribute('data-example')];
    });

    var tablesSection = $('#tables-section');
    tablesSection.classList.toggle('hidden', !showTables());
    $('#count-step-title').textContent = showTables() ? '4. Nombre de questions' : '3. Nombre de questions';
    $('#mode-step-title').textContent = showTables() ? '5. Type de questions' : '4. Type de questions';

    if (showTables()) {
      var sorted = setup.tables.slice().sort(function (a, b) { return a - b; });
      $('#tables-summary').textContent =
        sorted.length === 0 ? 'Aucune table cochée : les multiplications ne seront pas proposées.' :
        sorted.length === 1 ? 'Une seule table : le ' + sorted[0] + '.' :
        sorted.length + ' tables mélangées : ' + sorted.join(', ') + '.';
      var grid = $('#tables-grid');
      grid.innerHTML = '';
      for (var t = 2; t <= 10; t++) {
        (function (table) {
          var chip = document.createElement('button');
          chip.className = 'table-chip' + (setup.tables.indexOf(table) >= 0 ? ' selected' : '');
          chip.textContent = '×' + table;
          chip.addEventListener('click', function () {
            var idx = setup.tables.indexOf(table);
            if (idx >= 0) setup.tables.splice(idx, 1); else setup.tables.push(table);
            tap(); renderSetup();
          });
          grid.appendChild(chip);
        })(t);
      }
    }

    var canStart = setup.operation !== 'MUL' || setup.tables.length > 0;
    var startBtn = $('#btn-start');
    startBtn.disabled = !canStart;
    startBtn.textContent = canStart ? 'C’est parti ! ▶' : 'Choisis au moins une table';
    $('#setup-note').textContent =
      'Le chrono démarre dès la première question. Tu as ' + setup.count +
      ' questions à réussir : en cas d’erreur, tu réessaies sur la même question.';
  }

  function setupConfig() {
    return {
      profileId: currentProfile().id,
      operation: setup.operation,
      level: setup.level,
      tables: (setup.operation === 'ADD' || setup.operation === 'SUB') ? [] : setup.tables.slice(),
      count: setup.count,
      mode: setup.mode
    };
  }

  // ---------- Jeu ----------
  var game = null;

  function maxDigitsFor(config) {
    var maxResult;
    if (config.operation === 'ADD') maxResult = config.level === 'EASY' ? 40 : (config.level === 'MEDIUM' ? 198 : 398);
    else if (config.operation === 'SUB') maxResult = config.level === 'EASY' ? 20 : (config.level === 'MEDIUM' ? 100 : 200);
    else {
      var maxTable = config.tables.length ? Math.max.apply(null, config.tables) : 9;
      var maxOther = config.level === 'EASY' ? 5 : (config.level === 'MEDIUM' ? 9 : 12);
      maxResult = Math.max(maxTable * maxOther, config.operation === 'MIXED' ? 398 : 0);
    }
    return Math.max(2, Math.min(3, String(maxResult).length));
  }

  function elapsedNow() {
    if (!game) return 0;
    return game.accumulated + (game.paused ? 0 : Math.max(0, Date.now() - game.segmentStart));
  }

  function pauseGame() {
    if (game && !game.paused && !game.finished) {
      game.accumulated += Math.max(0, Date.now() - game.segmentStart);
      game.paused = true;
    }
  }

  function resumeGame() {
    if (game && game.paused && !game.finished) {
      game.segmentStart = Date.now();
      game.paused = false;
    }
  }

  function startGame(config) {
    var seed = Date.now() % 2147483647;
    game = {
      config: config,
      questions: L.generate(config, seed),
      seed: seed,
      index: 0,
      input: '',
      errorsList: config.count ? Array.apply(null, { length: config.count }).map(function () { return 0; }) : [],
      feedback: 'neutral',
      feedbackMessage: '',
      locked: false,
      finished: false,
      cancelled: false,
      accumulated: 0,
      segmentStart: Date.now(),
      paused: false,
      timerId: null
    };
    $('#game-avatar').innerHTML = avatarHTML(currentProfile());
    renderQuestion();
    showView('game');
    game.timerId = setInterval(function () {
      if (game) $('#game-timer').textContent = L.formatTime(elapsedNow(), true);
    }, 100);
    $('#game-timer').textContent = '0.0 s';
  }

  function renderQuestion() {
    var q = game.questions[game.index];
    var totalErrors = game.errorsList.reduce(function (s, n) { return s + n; }, 0);
    var errorsCurrent = game.errorsList[game.index] || 0;

    $('#game-progress').textContent = 'Question ' + (game.index + 1) + ' / ' + game.questions.length;
    var done = game.index + (game.feedback === 'correct' ? 1 : 0);
    $('#game-bar-fill').style.width = (done / game.questions.length * 100) + '%';

    var qLabel = L.questionText(q);
    var qEl = $('#game-question');
    qEl.textContent = qLabel;
    qEl.style.fontSize = qLabel.length > 13 ? '36px' : '46px';

    var maxDigits = maxDigitsFor(game.config);
    var answerRow = $('#game-answer');
    answerRow.className = 'answer-row' + (game.feedback === 'correct' ? ' correct' : game.feedback === 'wrong' ? ' wrong' : '');
    answerRow.innerHTML = '';
    for (var i = 0; i < maxDigits; i++) {
      var box = document.createElement('div');
      var ch = game.input[i] || '•';
      box.className = 'answer-box' + (game.input[i] ? '' : ' empty');
      box.textContent = ch;
      answerRow.appendChild(box);
    }

    var fb = $('#game-feedback');
    fb.className = game.feedback === 'correct' ? 'good' : game.feedback === 'wrong' ? 'bad' : '';
    fb.textContent = game.feedbackMessage || (totalErrors > 0 ? 'Erreurs : ' + totalErrors : 'À toi de jouer !');

    var hint = $('#game-hint');
    if (errorsCurrent >= 2) {
      hint.textContent = 'Indice : ' + L.hintFor(q);
      hint.classList.remove('hidden');
    } else {
      hint.classList.add('hidden');
    }

    var validateBtn = $('#key-validate');
    validateBtn.classList.toggle('ready', game.input.length > 0 && !game.locked);
    $$('#keypad button').forEach(function (b) {
      b.disabled = game.locked || (b.getAttribute('data-key') === 'validate' && game.input.length === 0);
    });
  }

  function shakeQuestion() {
    var wrap = $('#question-wrap');
    wrap.classList.remove('shake');
    void wrap.offsetWidth;
    wrap.classList.add('shake');
  }

  function validateAnswer() {
    if (!game || game.locked || game.input === '') return;
    var current = game;
    var q = current.questions[current.index];
    var value = parseInt(current.input, 10);

    if (value === q.answer) {
      current.feedback = 'correct';
      current.feedbackMessage = ENCOURAGEMENTS[Math.floor(Math.random() * ENCOURAGEMENTS.length)];
      current.locked = true;
      renderQuestion();
      soundCorrect(); vibrate(40);
      var isLast = current.index >= current.questions.length - 1;
      var finalTime = elapsedNow();
      setTimeout(function () {
        if (!game || game !== current || current.cancelled) return;
        if (isLast) {
          current.finished = true;
          clearInterval(current.timerId);
          var draft = {
            config: current.config,
            timeMs: finalTime,
            totalErrors: current.errorsList.reduce(function (s, n) { return s + n; }, 0),
            perQuestionErrors: current.questions.map(function (question, i) {
              return { question: question, errors: current.errorsList[i] || 0 };
            })
          };
          var saved = saveSeries(draft);
          renderResult(saved);
          showView('result');
          soundSuccess();
        } else {
          current.index += 1;
          current.input = '';
          current.feedback = 'neutral';
          current.feedbackMessage = '';
          current.locked = false;
          renderQuestion();
        }
      }, isLast ? 650 : 550);
    } else {
      current.errorsList[current.index] = (current.errorsList[current.index] || 0) + 1;
      current.feedback = 'wrong';
      current.feedbackMessage = RETRY[Math.floor(Math.random() * RETRY.length)];
      current.locked = true;
      current.input = '';
      renderQuestion();
      shakeQuestion();
      soundError(); vibrate(90);
      setTimeout(function () {
        if (!game || game !== current || current.cancelled || current.finished) return;
        current.feedback = 'neutral';
        current.locked = false;
        renderQuestion();
      }, 450);
    }
  }

  function abandonGame() {
    if (game) {
      game.cancelled = true;
      clearInterval(game.timerId);
      game = null;
    }
    renderHome();
    showView('home');
  }

  // ---------- Enregistrement d'une série ----------
  function saveSeries(draft) {
    var config = draft.config;
    var pid = config.profileId;
    ensureProfileData(pid);
    var stars = L.starsFor(config, draft.timeMs, draft.totalErrors);
    var now = Date.now();

    var key = recordKey(config);
    var previous = state.records[key];
    var isNewRecord = !previous || draft.timeMs < previous.timeMs;
    if (isNewRecord) {
      state.records[key] = {
        key: key, label: configLabel(config), timeMs: draft.timeMs,
        errors: draft.totalErrors, stars: stars, date: now
      };
    }

    state.history.push({
      profileId: pid, label: configLabel(config), timeMs: draft.timeMs,
      errors: draft.totalErrors, stars: stars, date: now
    });
    while (state.history.length > 100) state.history.shift();

    state.seriesCount[pid] += 1;
    var newCount = state.seriesCount[pid];

    var opsSeen = {};
    draft.perQuestionErrors.forEach(function (pq) { opsSeen[pq.question.operation] = true; });
    if (config.operation !== 'MIXED') opsSeen[config.operation] = true;
    Object.keys(opsSeen).forEach(function (op) {
      if (state.opsDone[pid].indexOf(op) < 0) state.opsDone[pid].push(op);
    });

    draft.perQuestionErrors.forEach(function (pq) {
      var table = pq.question.targetTable;
      if (table == null) return;
      if (state.tablesDone[pid].indexOf(table) < 0) state.tablesDone[pid].push(table);
      var stat = state.tableStats[pid][table];
      stat.presentations += 1;
      stat.errors += pq.errors;
      if (pq.errors === 0) stat.firstTry += 1;
    });

    if (stars === 3) {
      var k3 = config.operation + '|' + config.level;
      state.threeStar[pid][k3] = (state.threeStar[pid][k3] || 0) + 1;
    }

    var candidates = [];
    if (newCount >= 1) candidates.push('first_series');
    if (draft.totalErrors === 0) candidates.push('perfect');
    if (isNewRecord) candidates.push('first_record');
    if (stars === 3) candidates.push('lightning');
    if (['ADD', 'SUB', 'MUL', 'MIXED'].every(function (op) { return state.opsDone[pid].indexOf(op) >= 0; })) candidates.push('explorer');
    if ([2, 3, 4, 5, 6, 7, 8, 9].every(function (t) { return state.tablesDone[pid].indexOf(t) >= 0; })) candidates.push('table_master');
    if (newCount >= 10) candidates.push('ten_series');
    if (newCount >= 20) candidates.push('twenty_series');
    if (config.level === 'EXPERT' && draft.totalErrors === 0) candidates.push('expert_perfect');
    if (config.mode !== 'CLASSIC') candidates.push('hole_explorer');

    var newBadges = [];
    candidates.forEach(function (id) {
      if (state.badges[pid].indexOf(id) < 0) {
        state.badges[pid].push(id);
        var def = BADGES.filter(function (b) { return b.id === id; })[0];
        if (def) newBadges.push(def);
      }
    });

    var suggest = stars === 3 && L.nextLevel(config.level) !== null &&
      threeStars(pid, config.operation, config.level) >= 3;

    saveState();
    return {
      draft: draft, stars: stars, isNewRecord: isNewRecord,
      newBadges: newBadges, suggestNextLevel: suggest
    };
  }

  // ---------- Résultat ----------
  function starHTML(stars) {
    var s = '';
    for (var i = 0; i < 3; i++) s += '<span class="' + (i < stars ? 'on' : 'off') + '">★</span>';
    return s;
  }

  function launchConfetti() {
    var canvas = $('#confetti');
    var view = $('#view-result');
    var ctx = canvas.getContext('2d');
    canvas.width = view.clientWidth || window.innerWidth;
    canvas.height = view.clientHeight || window.innerHeight;
    var colors = ['#E05252', '#E9A426', '#2F7D4F', '#2463A6', '#9B6DD6', '#FF8A3D'];
    var pieces = [];
    for (var i = 0; i < 70; i++) {
      pieces.push({
        x: Math.random() * canvas.width, y: -20 - Math.random() * canvas.height,
        w: 6 + Math.random() * 8, h: 10 + Math.random() * 10,
        color: colors[i % colors.length], speed: 1.2 + Math.random() * 2,
        drift: Math.random() * 2 - 1
      });
    }
    var start = Date.now();
    function frame() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach(function (p) {
        p.y += p.speed; p.x += p.drift * 0.4;
        if (p.y > canvas.height + 20) { p.y = -20; p.x = Math.random() * canvas.width; }
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, p.w, p.h);
      });
      if (Date.now() - start < 3000) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    requestAnimationFrame(frame);
  }

  var lastSaved = null;
  function renderResult(saved) {
    lastSaved = saved;
    var draft = saved.draft;
    var config = draft.config;
    $('#result-avatar').innerHTML = avatarHTML(currentProfile());
    $('#result-title').textContent = saved.stars === 3 ? 'Excellent, série parfaite !' :
      saved.stars === 2 ? 'Bravo, très bien joué !' : 'Série terminée, bravo !';
    $('#result-stars').innerHTML = starHTML(saved.stars);
    $('#result-time').textContent = L.formatTime(draft.timeMs, true);
    $('#result-errors').textContent = draft.totalErrors === 0 ? 'Aucune erreur, parfait !' :
      draft.totalErrors + ' erreur' + (draft.totalErrors > 1 ? 's' : '') + ' pendant la série';
    $('#result-config').textContent = configLabel(config);
    $('#result-record').classList.toggle('hidden', !saved.isNewRecord);

    var badgesWrap = $('#result-badges');
    badgesWrap.innerHTML = saved.newBadges.map(function (b) {
      return '<div class="badge-unlock">Badge débloqué : ' + esc(b.label) + '</div>';
    }).join('');

    var retravailler = draft.perQuestionErrors.filter(function (pq) { return pq.errors > 0; })
      .map(function (pq) { return pq.question; });
    $('#result-retravailler').classList.toggle('hidden', retravailler.length === 0);
    $('#result-retravailler-list').innerHTML = retravailler.map(function (q) {
      return '<div class="retravailler-item">' + esc(L.classicText(q)) + '</div>';
    }).join('');

    var showNext = saved.suggestNextLevel && L.nextLevel(config.level) !== null;
    $('#result-next').classList.toggle('hidden', !showNext);
    if (showNext) {
      $('#result-next-text').textContent = 'Trois séries à 3 étoiles : tu peux essayer le niveau ' +
        L.LEVEL_LABELS[L.nextLevel(config.level)] + '.';
      $('#btn-next-level').onclick = function () {
        tap();
        applyPreset({
          operation: config.operation, level: L.nextLevel(config.level),
          tables: config.tables, count: config.count, mode: config.mode
        });
        showView('setup');
      };
    }
    launchConfetti();
  }

  // ---------- Records ----------
  function dateLabel(ts) {
    return new Date(ts).toLocaleDateString('fr-FR');
  }

  function renderRecords() {
    var profile = currentProfile();
    var pid = profile.id;
    ensureProfileData(pid);
    $('#records-profile').textContent = 'Profil : ' + profile.name;

    var records = Object.keys(state.records).map(function (k) { return state.records[k]; })
      .filter(function (r) { return r.key.indexOf(pid + '|') === 0; })
      .sort(function (a, b) { return a.label.localeCompare(b.label); });
    $('#records-list').innerHTML = records.length === 0
      ? '<div class="card">Pas encore de record : termine ta première série pour apparaître ici !</div>'
      : records.map(function (r) {
          return '<div class="record-row"><div><div class="row-title">' + esc(r.label) + '</div>' +
            '<div class="row-sub">' + '★'.repeat(r.stars) + ' · ' + r.errors + ' erreur(s) · ' + dateLabel(r.date) + '</div></div>' +
            '<div class="big-time">' + L.formatTime(r.timeMs, true) + '</div></div>';
        }).join('');

    var history = state.history.filter(function (h) { return h.profileId === pid; }).slice(-15).reverse();
    $('#history-list').innerHTML = history.length === 0
      ? '<div class="card">Aucune partie pour le moment.</div>'
      : history.map(function (h) {
          return '<div class="history-row"><div><div class="row-title">' + esc(h.label) + '</div>' +
            '<div class="row-sub">' + '★'.repeat(h.stars) + ' · ' + h.errors + ' erreur(s) · ' + dateLabel(h.date) + '</div></div>' +
            '<div class="big-time">' + L.formatTime(h.timeMs, true) + '</div></div>';
        }).join('');

    $('#badges-grid').innerHTML = BADGES.map(function (b) {
      var unlocked = state.badges[pid].indexOf(b.id) >= 0;
      return '<div class="badge-cell' + (unlocked ? ' unlocked' : '') + '">' +
        '<div class="bstar">' + (unlocked ? '★' : '☆') + '</div>' +
        '<div class="blabel">' + esc(b.label) + '</div>' +
        '<div class="bdesc">' + esc(b.description) + '</div></div>';
    }).join('');
  }

  // ---------- Statistiques parents ----------
  function weakTable(pid) {
    ensureProfileData(pid);
    var best = null;
    for (var t = 2; t <= 10; t++) {
      var s = state.tableStats[pid][t];
      if (s.presentations < 5) continue;
      var rate = s.presentations ? s.errors / s.presentations : 0;
      if (!best || rate > best.rate || (rate === best.rate && s.errors > best.stat.errors)) {
        best = { stat: s, rate: rate };
      }
    }
    return best;
  }

  function renderParentStats() {
    var profile = currentProfile();
    var pid = profile.id;
    ensureProfileData(pid);
    $('#stats-profile').textContent = 'Profil : ' + profile.name;

    var weak = weakTable(pid);
    $('#weak-card').classList.toggle('hidden', !weak);
    $('#weak-empty').classList.toggle('hidden', !!weak);
    if (weak) {
      $('#weak-title').textContent = 'Table à retravailler : ×' + weak.stat.table;
      $('#weak-text').textContent = weak.stat.presentations + ' présentation(s), taux d’erreur ' +
        Math.round(weak.rate * 100) + ' %.';
      $('#btn-weak').onclick = function () {
        tap();
        applyPreset({ operation: 'MUL', level: 'MEDIUM', tables: [weak.stat.table], count: 10, mode: 'CLASSIC' });
        showView('setup');
      };
    }

    var wrap = $('#parent-stats-list');
    wrap.innerHTML = '';
    for (var t = 2; t <= 10; t++) {
      var s = state.tableStats[pid][t];
      var rate = s.presentations ? s.errors / s.presentations : 0;
      var row = document.createElement('div');
      row.className = 'stat-row';
      row.innerHTML =
        '<div class="table-badge">×' + t + '</div>' +
        '<div style="flex:1"><div class="row-sub" style="color:var(--ink);font-weight:700">' +
        s.presentations + ' question(s) · ' + s.errors + ' erreur(s) · ' + s.firstTry + ' réussie(s) du premier coup</div>' +
        '<div class="stat-bar"><div class="stat-bar-fill" style="width:' + Math.round(rate * 100) + '%"></div></div></div>';
      wrap.appendChild(row);
    }
  }

  // ---------- Réglages parents ----------
  function removeProfileData(pid) {
    Object.keys(state.records).forEach(function (k) {
      if (k.indexOf(pid + '|') === 0) delete state.records[k];
    });
    state.history = state.history.filter(function (h) { return h.profileId !== pid; });
    delete state.badges[pid];
    delete state.seriesCount[pid];
    delete state.opsDone[pid];
    delete state.tablesDone[pid];
    delete state.threeStar[pid];
    delete state.tableStats[pid];
  }

  function renderParents() {
    var profile = currentProfile();
    var pid = profile.id;

    var avatarWrap = $('#avatar-options');
    avatarWrap.innerHTML = '';
    [0, 1, 2, 3].forEach(function (avatarIndex) {
      var candidate = { id: pid, name: profile.name, avatar: avatarIndex };
      var btn = document.createElement('button');
      btn.className = 'profile-choice' + (profile.avatar === avatarIndex ? ' selected' : '');
      btn.innerHTML = avatarHTML(candidate);
      btn.addEventListener('click', function () {
        profile.avatar = avatarIndex;
        saveState(); tap(); renderParents(); renderHome();
      });
      avatarWrap.appendChild(btn);
    });

    $('#profile-name').value = profile.name;
    $('#set-sound').checked = !!state.sound;
    $('#set-vibration').checked = !!state.vibration;

    var list = $('#parents-profiles');
    list.innerHTML = state.profiles.map(function (p) {
      var current = p.id === pid;
      return '<div class="parent-profile-row"><div class="left">' + avatarHTML(p, true) +
        '<span>' + esc(p.name) + '</span></div>' +
        (current ? '<span class="current-badge">En cours</span>'
          : '<button class="choose-btn" data-choose="' + esc(p.id) + '">Choisir</button>') +
        '</div>';
    }).join('');
    list.querySelectorAll('[data-choose]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.currentId = btn.getAttribute('data-choose');
        saveState(); tap(); renderParents(); renderHome(); renderSetup();
      });
    });
    $('#btn-add-profile').style.display = state.profiles.length < 4 ? '' : 'none';
    $('#profiles-max').classList.toggle('hidden', state.profiles.length < 4);
    $('#btn-delete-profile').classList.toggle('hidden', state.profiles.length <= 1);
  }

  // ---------- Événements ----------
  function bindEvents() {
    $$('[data-goto]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        tap();
        var target = btn.getAttribute('data-goto');
        if (target === 'home') renderHome();
        showView(target);
      });
    });

    $('#btn-play').addEventListener('click', function () {
      tap(); applyPreset({ operation: 'ADD', level: 'EASY', tables: [2, 3, 4, 5, 10], count: 10, mode: 'CLASSIC' }); showView('setup');
    });
    $('#btn-records').addEventListener('click', function () { tap(); renderRecords(); showView('records'); });
    $('#btn-parent-stats').addEventListener('click', function () { tap(); renderParentStats(); showView('parent-stats'); });
    $('#btn-parents').addEventListener('click', function () { tap(); renderParents(); showView('parents'); });

    $$('.seg-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var group = btn.getAttribute('data-group');
        var value = btn.getAttribute('data-value');
        if (group === 'count') setup.count = parseInt(value, 10);
        else setup[group] = value;
        if (group === 'operation' && (value === 'MUL' || value === 'MIXED') && setup.tables.length === 0) {
          setup.tables = [2, 3, 4, 5, 10];
        }
        tap(); renderSetup();
      });
    });

    $('#btn-tables-easy').addEventListener('click', function () { setup.tables = [2, 3, 4, 5, 10]; tap(); renderSetup(); });
    $('#btn-tables-all').addEventListener('click', function () {
      setup.tables = [2, 3, 4, 5, 6, 7, 8, 9, 10]; tap(); renderSetup();
    });

    $('#btn-start').addEventListener('click', function () {
      if ($('#btn-start').disabled) return;
      tap(); startGame(setupConfig());
    });

    $('#game-back').addEventListener('click', function () {
      if (confirm('Quitter la série ? Le temps écoulé et les réponses ne seront pas enregistrés.')) {
        abandonGame();
      }
    });

    $$('#keypad button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!game || game.locked) return;
        var key = btn.getAttribute('data-key');
        if (key === 'validate') { validateAnswer(); return; }
        if (key === 'back') {
          game.input = game.input.slice(0, -1);
        } else if (game.input.length < maxDigitsFor(game.config)) {
          game.input += key;
        } else {
          return;
        }
        soundPop(); vibrate(18);
        renderQuestion();
      });
    });

    document.addEventListener('keydown', function (e) {
      if (!game || !$('#view-game').classList.contains('active')) return;
      if (game.locked) return;
      if (/^\d$/.test(e.key)) {
        if (game.input.length < maxDigitsFor(game.config)) { game.input += e.key; soundPop(); renderQuestion(); }
      } else if (e.key === 'Backspace') {
        game.input = game.input.slice(0, -1); renderQuestion();
      } else if (e.key === 'Enter') {
        validateAnswer();
      }
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) pauseGame(); else { resumeGame(); if (game) $('#game-timer').textContent = L.formatTime(elapsedNow(), true); }
    });

    $('#btn-replay').addEventListener('click', function () {
      if (lastSaved) { tap(); startGame(lastSaved.draft.config); }
    });
    $('#btn-result-setup').addEventListener('click', function () {
      if (!lastSaved) return;
      tap();
      var c = lastSaved.draft.config;
      applyPreset({ operation: c.operation, level: c.level, tables: c.tables, count: c.count, mode: c.mode });
      showView('setup');
    });
    $('#btn-result-home').addEventListener('click', function () { tap(); renderHome(); showView('home'); });

    $('#btn-save-name').addEventListener('click', function () {
      var name = $('#profile-name').value.trim();
      if (name) currentProfile().name = name;
      saveState(); tap(); renderParents(); renderHome();
    });
    $('#set-sound').addEventListener('change', function (e) {
      state.sound = e.target.checked; saveState(); if (state.sound) soundPop();
    });
    $('#set-vibration').addEventListener('change', function (e) {
      state.vibration = e.target.checked; saveState(); if (state.vibration) vibrate(40);
    });
    $('#btn-add-profile').addEventListener('click', function () {
      if (state.profiles.length >= 4) return;
      var np = {
        id: 'p' + Date.now(), name: 'Profil ' + (state.profiles.length + 1),
        avatar: state.profiles.length % 2
      };
      state.profiles.push(np);
      state.currentId = np.id;
      saveState(); tap(); renderParents(); renderHome(); renderSetup();
    });
    $('#btn-reset-profile').addEventListener('click', function () {
      var p = currentProfile();
      if (confirm('Tout effacer pour ' + p.name + ' ? Les records, badges, historiques et statistiques seront définitivement supprimés.')) {
        removeProfileData(p.id); saveState(); tap(); renderParents(); renderHome();
      }
    });
    $('#btn-delete-profile').addEventListener('click', function () {
      var p = currentProfile();
      if (!confirm('Supprimer ' + p.name + ' ? Le profil et toutes ses données seront définitivement supprimés.')) return;
      removeProfileData(p.id);
      state.profiles = state.profiles.filter(function (x) { return x.id !== p.id; });
      state.currentId = state.profiles[0].id;
      saveState(); tap(); renderParents(); renderHome(); renderSetup(); showView('home');
    });
  }

  // ---------- Démarrage ----------
  applyPreset(setup);
  renderHome();
  bindEvents();
  showView('home');

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* PWA optionnelle hors ligne */ });
    });
  }

  // Accès pour tests navigateur automatisés.
  window.CalcWebApp = {
    getState: function () { return state; },
    getGame: function () { return game; },
    startGame: startGame,
    applyPreset: applyPreset,
    showView: showView,
    setupConfig: setupConfig,
    renderHome: renderHome
  };
})();
