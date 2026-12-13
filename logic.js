/* Logique pure du jeu — version web autonome (snapshot, sur demande uniquement).
   Ne dépend d'aucun code Android. Même règles que la version de référence. */
(function (global) {
  'use strict';

  var OPERATIONS = {
    ADD: { label: 'Addition', symbol: '+' },
    SUB: { label: 'Soustraction', symbol: '−' },
    MUL: { label: 'Multiplication', symbol: '×' },
    MIXED: { label: 'Mélange', symbol: '+ − ×' }
  };
  var LEVELS = ['EASY', 'MEDIUM', 'EXPERT'];
  var LEVEL_LABELS = { EASY: 'Facile', MEDIUM: 'Moyen', EXPERT: 'Expert' };

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randInt(random, min, maxInclusive) {
    return min + Math.floor(random() * (maxInclusive - min + 1));
  }

  function applyOp(op, a, b) {
    if (op === 'SUB') return a - b;
    if (op === 'MUL') return a * b;
    return a + b;
  }

  function resolveOperation(config, random) {
    if (config.operation !== 'MIXED') return config.operation;
    var pool = ['ADD', 'SUB'];
    if (config.tables && config.tables.length > 0) pool.push('MUL');
    return pool[Math.floor(random() * pool.length)];
  }

  function resolveMode(config, random) {
    if (config.mode === 'HOLE') return 'HOLE';
    if (config.mode === 'MIXED_MODE') return random() < 0.5 ? 'HOLE' : 'CLASSIC';
    return 'CLASSIC';
  }

  function makeQuestion(config, random) {
    var op = resolveOperation(config, random);
    var mode = resolveMode(config, random);
    var missing = mode === 'CLASSIC' ? 'NONE' : (random() < 0.5 ? 'FIRST' : 'SECOND');
    var a, b, answer, targetTable = null;

    if (op === 'ADD') {
      if (config.level === 'EASY') { a = randInt(random, 2, 19); b = randInt(random, 2, 19); }
      else if (config.level === 'MEDIUM') { a = randInt(random, 11, 99); b = randInt(random, 11, 99); }
      else { a = randInt(random, 21, 199); b = randInt(random, 21, 199); }
      answer = missing === 'NONE' ? a + b : (missing === 'FIRST' ? a : b);
    } else if (op === 'SUB') {
      if (config.level === 'EASY') a = randInt(random, 6, 20);
      else if (config.level === 'MEDIUM') a = randInt(random, 21, 100);
      else a = randInt(random, 51, 200);
      b = randInt(random, 2, a - 1); // b < a : résultat toujours >= 1
      answer = missing === 'NONE' ? a - b : (missing === 'FIRST' ? a : b);
    } else { // MUL
      var tables = (config.tables && config.tables.length > 0) ? config.tables : [2];
      var table = tables[Math.floor(random() * tables.length)];
      var other;
      if (config.level === 'EASY') other = randInt(random, 2, 5);
      else if (config.level === 'MEDIUM') other = randInt(random, 2, 9);
      else other = randInt(random, 3, 12);
      targetTable = table;
      var first = random() < 0.4 ? other : table;
      var second = first === table ? other : table;
      a = first; b = second;
      answer = missing === 'NONE' ? a * b : (missing === 'FIRST' ? a : b);
    }

    return {
      operation: op, a: a, b: b, answer: answer, missing: missing,
      targetTable: targetTable, result: applyOp(op, a, b), symbol: OPERATIONS[op].symbol
    };
  }

  function generate(config, seed) {
    var random = mulberry32(seed);
    var result = [];
    var seen = {};
    var guard = 0;
    while (result.length < config.count && guard < config.count * 500) {
      guard++;
      var q = makeQuestion(config, random);
      var key = q.operation + '|' + q.a + '|' + q.b + '|' + q.missing;
      if (!seen[key]) { seen[key] = true; result.push(q); }
    }
    while (result.length < config.count) result.push(makeQuestion(config, random));
    return result;
  }

  function questionText(q) {
    if (q.missing === 'FIRST') return '? ' + q.symbol + ' ' + q.b + ' = ' + q.result;
    if (q.missing === 'SECOND') return q.a + ' ' + q.symbol + ' ? = ' + q.result;
    return q.a + ' ' + q.symbol + ' ' + q.b + ' = ?';
  }

  function classicText(q) {
    return q.a + ' ' + q.symbol + ' ' + q.b + ' = ' + q.result;
  }

  function hintFor(q) {
    var a = q.a, b = q.b;
    if (q.operation === 'ADD') {
      if (q.missing !== 'NONE') {
        var known = q.missing === 'FIRST' ? b : a;
        return 'Pour retrouver le nombre manquant : ' + q.result + ' − ' + known + '.';
      }
      if (b >= 10) return 'Décompose : ' + a + ' + ' + (Math.floor(b / 10) * 10) + ' + ' + (b % 10) + '.';
      var toTen = 10 - (a % 10);
      if (a % 10 !== 0 && b > toTen) return 'Passe par la dizaine : ' + a + ' + ' + toTen + ' + ' + (b - toTen) + '.';
      return 'Avance petit à petit : ' + a + ' + ' + Math.floor(b / 2) + ' + ' + (b - Math.floor(b / 2)) + '.';
    }
    if (q.operation === 'SUB') {
      if (q.missing === 'FIRST') return 'Le nombre manquant est avant le « − » : pars de ' + q.result + ' et ajoute ' + b + '.';
      if (q.missing === 'SECOND') return 'Pour trouver ce qu’on enlève : ' + a + ' − ' + q.result + '.';
      if (b >= 10) return 'Décompose : ' + a + ' − ' + (Math.floor(b / 10) * 10) + ' − ' + (b % 10) + '.';
      return 'Compte à rebours depuis ' + a + ' : encore ' + b + ' pas.';
    }
    // MUL
    if (q.missing !== 'NONE') {
      var knownMul = q.missing === 'FIRST' ? b : a;
      return 'Cherche dans la table de ' + knownMul + ' : quel nombre donne ' + q.result + ' ?';
    }
    if (b <= 6) {
      var parts = [];
      for (var i = 0; i < b; i++) parts.push(String(a));
      return 'Addition répétée : ' + parts.join(' + ') + '.';
    }
    return 'Une de moins, plus une de plus : ' + a + ' × ' + (b - 1) + ' + ' + a + '.';
  }

  function starsFor(config, timeMs, errors) {
    var secPerQuestion = config.level === 'EASY' ? 4 : (config.level === 'MEDIUM' ? 6 : 8);
    if (config.operation === 'MUL') secPerQuestion += 1;
    if (config.mode !== 'CLASSIC') secPerQuestion += 1;
    var target3 = config.count * secPerQuestion * 1000;
    var target2 = target3 * 9 / 5;
    if (errors === 0 && timeMs <= target3) return 3;
    if (errors === 0) return 2;
    if (errors <= 2 && timeMs <= target2) return 2;
    return 1;
  }

  function formatTime(ms, tenths) {
    var totalSeconds = Math.floor(ms / 1000);
    var minutes = Math.floor(totalSeconds / 60);
    var seconds = totalSeconds % 60;
    if (tenths) {
      var t = Math.floor((ms % 1000) / 100);
      return minutes > 0 ? minutes + ':' + String(seconds).padStart(2, '0') + '.' + t : seconds + '.' + t + ' s';
    }
    return minutes > 0 ? minutes + ':' + String(seconds).padStart(2, '0') : seconds + ' s';
  }

  function nextLevel(level) {
    if (level === 'EASY') return 'MEDIUM';
    if (level === 'MEDIUM') return 'EXPERT';
    return null;
  }

  var api = {
    OPERATIONS: OPERATIONS, LEVELS: LEVELS, LEVEL_LABELS: LEVEL_LABELS,
    mulberry32: mulberry32, generate: generate, questionText: questionText,
    classicText: classicText, hintFor: hintFor, starsFor: starsFor,
    formatTime: formatTime, nextLevel: nextLevel
  };
  global.CalcLogic = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
