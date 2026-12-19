/**
 * LRC & Enhanced-LRC Parser, CJK/Latin Tokenizer, and Song Structure Analyzer
 * Ported & enhanced from Kinetic Lyrics for Jianying Pro 12.0.0 Studio.
 */
(function (global) {
  'use strict';

  const CJK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
  const RTL_RE = /[\p{Script=Arabic}\p{Script=Hebrew}]/u;
  const CREDIT_RE = /^(作词|作曲|编曲|制作|监制|混音|母带|和声|吉他|贝斯|鼓|录音|弦乐|出品|发行|词|曲|演唱|歌手|producer|produced by|composer|composed by|lyricist|lyrics by|lyrics|written by|arrange|arranged by|mix|mixed by|master)[^:：]{0,14}[:：]/i;
  const ENT = {
    amp: '&', apos: "'", quot: '"', lt: '<', gt: '>', nbsp: ' ',
    rsquo: '\u2019', lsquo: '\u2018', rdquo: '\u201d', ldquo: '\u201c',
    hellip: '\u2026', mdash: '\u2014', ndash: '\u2013'
  };

  const SEG_ZH = (typeof Intl !== 'undefined' && Intl.Segmenter)
    ? new Intl.Segmenter('zh-CN', { granularity: 'word' })
    : null;

  function decodeEnt(t) {
    return String(t).replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (m, e) => {
      if (e[0] === '#') {
        const c = (e[1] === 'x' || e[1] === 'X') ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return c > 0 && c < 0x110000 && !(c >= 0xD800 && c <= 0xDFFF) ? String.fromCodePoint(c) : m;
      }
      const v = ENT[e.toLowerCase()];
      return v != null ? v : m;
    });
  }

  function hashStr(t) {
    let h = 2166136261;
    for (const c of String(t)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return h >>> 0;
  }

  function seeded(seed) {
    let s = seed | 0;
    return () => {
      s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Tokenize a lyric line into typographic word units.
   * For CJK lines without spaces, uses Intl.Segmenter and merges tiny 1-char fragments
   * into natural 2-4 char rhythmic units so kinetic typography looks balanced.
   */
  function tokenize(text) {
    const str = String(text || '').trim();
    if (!str) return [];
    // If line already contains explicit spaces separating CJK phrases (e.g. from enhanced LRC), respect them!
    if (!CJK_RE.test(str)) {
      return str.split(/\s+/).filter(Boolean);
    }
    if (/\s+/.test(str)) {
      const spaced = str.split(/\s+/).filter(Boolean);
      if (spaced.length >= 2 && spaced.every(p => p.length <= 8)) {
        return spaced;
      }
    }
    const out = [];
    if (SEG_ZH) {
      for (const sg of SEG_ZH.segment(str)) {
        const t = sg.segment.trim();
        if (!t) continue;
        if (!sg.isWordLike && out.length && /^[\p{P}\p{S}]+$/u.test(t)) {
          out[out.length - 1] += t;
          continue;
        }
        out.push(t);
      }
    } else {
      for (const ch of str.replace(/\s+/g, '')) out.push(ch);
    }
    const merged = [];
    for (const t of out) {
      if (merged.length && merged[merged.length - 1].length < 2 && CJK_RE.test(t) && t.length < 2) {
        merged[merged.length - 1] += t;
      } else {
        merged.push(t);
      }
    }
    // If still too many tiny tokens (> 8 CJK tokens), gently pair adjacent 1-2 char tokens
    if (merged.length > 8 && CJK_RE.test(str)) {
      const compact = [];
      for (const t of merged) {
        if (compact.length && compact[compact.length - 1].length + t.length <= 4 && CJK_RE.test(compact[compact.length - 1]) && CJK_RE.test(t)) {
          compact[compact.length - 1] += t;
        } else {
          compact.push(t);
        }
      }
      return compact;
    }
    return merged;
  }

  /**
   * Parse explicit user line breaks (\n or escaped \\n) into flat word list + per-row word index groups.
   * Returns { words, manualGroups } where manualGroups is null when there are no manual line breaks.
   */
  function parseManualLineGroups(text) {
    const raw = String(text || '').replace(/\\n/g, '\n');
    if (!/\r?\n/.test(raw)) {
      return { words: tokenize(raw), manualGroups: null };
    }
    const segs = raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if (segs.length <= 1) {
      return { words: tokenize(segs[0] || ''), manualGroups: null };
    }
    const words = [];
    const manualGroups = [];
    for (const seg of segs) {
      const segWords = tokenize(seg);
      if (!segWords.length) continue;
      const g = [];
      for (const w of segWords) {
        g.push(words.length);
        words.push(w);
      }
      manualGroups.push(g);
    }
    return {
      words,
      manualGroups: manualGroups.length >= 2 ? manualGroups : null
    };
  }

  const EN_FUNC_WORDS = new Set([
    'a', 'an', 'the', 'to', 'of', 'in', 'on', 'at', 'it', 'is', 'be', 'as', 'by', 'or', 'if', 'so', 'up',
    'and', 'but', 'for', 'my', 'me', 'we', 'us', 'he', 'she', 'you', 'your', 'his', 'her', 'its', 'our',
    'that', 'this', 'with', 'from', 'have', 'had', 'has', 'was', 'were', 'are', 'not', 'i', "i'm", "it's",
    "we're", "you're", "don't", "can't", "won't", "i'll", "i've", "we'll", "that's", 'im', 'its', 'cause', "'cause"
  ]);

  function countWordSyllables(word) {
    const raw = String(word || '').trim();
    if (!raw) return 1;
    // Count CJK ideographs / kana / hangul directly (each character = 1 sung syllable)
    const cjkMatches = raw.match(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/g);
    const cjkN = cjkMatches ? cjkMatches.length : 0;
    const latin = raw.replace(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/g, ' ').toLowerCase();
    const parts = latin.split(/[^a-zà-öø-ÿ']+/).filter(Boolean);
    let latN = 0;
    for (const part of parts) {
      const clean = part.replace(/^'+|'+$/g, '');
      if (!clean) continue;
      if (clean.length <= 3) {
        latN += 1;
        continue;
      }
      const noApos = clean.replace(/'/g, '');
      const groups = noApos.match(/[aeiouyà-öø-ÿ]+/g);
      let s = groups ? groups.length : 1;
      // Silent trailing -e (e.g. "hands"->1, "came"->1, "flames"->1, "love"->1, but "table"->2)
      if (s > 1 && /[^aeiouyl]e$/.test(noApos)) s -= 1;
      if (s > 1 && /[^aeiouy]es$/.test(noApos) && !/(ch|sh|s|x|z)es$/.test(noApos)) s -= 1;
      if (s > 1 && /[^td]ed$/.test(noApos)) s -= 1;
      latN += Math.max(1, s);
    }
    // Hyphenated melisma (e.g. "view-oh", "oh-oh") gets subtle extra hold
    const melisma = /-/.test(raw) ? 0.35 : 0;
    return Math.max(1, cjkN + latN + melisma);
  }

  /**
   * Estimate natural singing weights & post-word breath pauses for every word in a lyric line.
   * Shared by both pure-LRC fallback timing and audio-driven Viterbi vocal alignment!
   */
  function estimateWordWeights(words) {
    const n = (words && words.length) ? words.length : 0;
    const speakW = new Array(n);
    const pauseW = new Array(n);
    const hasPauseAfter = new Array(n);
    let totalSyllables = 0;
    let totalPauseW = 0;

    for (let i = 0; i < n; i++) {
      const raw = String(words[i] || '').trim();
      const syl = countWordSyllables(raw);
      totalSyllables += syl;
      const core = raw.toLowerCase().replace(/^[^a-z0-9\u3040-\u9fff\uac00-\ud7af']+|[^a-z0-9\u3040-\u9fff\uac00-\ud7af']+$/g, '');
      const isCJKWord = CJK_RE.test(raw);
      let sw;
      if (isCJKWord) {
        sw = Math.max(0.85, syl * 0.96);
      } else if (syl <= 1.05 && EN_FUNC_WORDS.has(core)) {
        // Unstressed English function words ("to", "and", "the", "it", "you") sing ~28% quicker
        sw = 0.72;
      } else {
        sw = 0.92 + Math.max(0, syl - 1) * 0.72;
      }
      // Subtle extra weight on expressive elongated interjections ("Oh,", "Whoa", "Yeah")
      if (/^(oh+|ooh+|ah+|whoa+|yeah+|hey+)$/i.test(core)) sw *= 1.25;
      speakW[i] = sw;

      // Clause / breath punctuation pause AFTER word i (never after the last word of a line)
      let pw = 0;
      if (i < n - 1) {
        if (/[;；!！?？…—–\.]$/.test(raw) || /\.\.\.$/.test(raw)) {
          pw = 1.95;
        } else if (/[,，、:：]$/.test(raw)) {
          pw = 1.35;
        }
      }
      pauseW[i] = pw;
      hasPauseAfter[i] = pw > 0;
      totalPauseW += pw;
    }

    return { speakW, pauseW, hasPauseAfter, totalSyllables, totalPauseW };
  }

  function wordTimes(words, t0, t1) {
    if (!words || !words.length) return [];
    if (words.length === 1) return [t0];
    const dur = Math.max(0.4, (t1 || (t0 + 4)) - t0);
    const { speakW, pauseW, totalSyllables, totalPauseW } = estimateWordWeights(words);
    // Natural phrase span: respects syllable count + punctuation breaths without stretching short phrases across long silences
    const naturalMax = Math.max(0.45, totalSyllables * 0.44 + totalPauseW * 0.28 + 0.18);
    const span = Math.min(dur * 0.84, naturalMax);
    let tot = 0;
    for (let i = 0; i < words.length; i++) tot += speakW[i] + pauseW[i];
    tot = tot || 1;
    let acc = 0;
    return words.map((_, i) => {
      const t = t0 + (span * acc) / tot;
      acc += speakW[i] + pauseW[i];
      return t;
    });
  }

  function scriptOf(t) {
    const c = { han: 0, kana: 0, hang: 0, lat: 0, cyr: 0, ar: 0, he: 0, th: 0 };
    for (const ch of t || '') {
      if (/\p{Script=Han}/u.test(ch)) c.han++;
      else if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(ch)) c.kana++;
      else if (/\p{Script=Hangul}/u.test(ch)) c.hang++;
      else if (/\p{Script=Latin}/u.test(ch)) c.lat++;
      else if (/\p{Script=Cyrillic}/u.test(ch)) c.cyr++;
      else if (/\p{Script=Arabic}/u.test(ch)) c.ar++;
      else if (/\p{Script=Hebrew}/u.test(ch)) c.he++;
      else if (/\p{Script=Thai}/u.test(ch)) c.th++;
    }
    if (c.kana) { c.kana += c.han; c.han = 0; }
    let best = null, n = 0;
    for (const k in c) {
      if (c[k] > n) { n = c[k]; best = k; }
    }
    return best;
  }

  function dropTranslations(lines) {
    const sc = lines.map(L => L.text ? scriptOf(L.text) : null);
    const cnt = {};
    for (const s of sc) if (s) cnt[s] = (cnt[s] || 0) + 1;
    const tot = Object.values(cnt).reduce((a, b) => a + b, 0);
    let main = null, mn = 0;
    for (const k in cnt) if (cnt[k] > mn) { mn = cnt[k]; main = k; }
    if (!main || tot < 4) return lines;
    return lines.filter((L, i) => {
      if (!L.text || !sc[i] || sc[i] === main) return true;
      for (let j = Math.max(0, i - 3); j < Math.min(lines.length, i + 4); j++) {
        if (j !== i && sc[j] === main && Math.abs(lines[j].t - L.t) < 0.6) return false;
      }
      return true;
    });
  }

  /**
   * Parse LRC text (standard or enhanced <mm:ss.xx> word-timed) or SRT text.
   * Returns { meta: { title, artist, album, offsetMs }, rawLines }
   */
  function parseLRC(txt, options) {
    const opts = Object.assign({ filterCredits: true }, options);
    const cleanTxt = decodeEnt(String(txt || '').replace(/^\uFEFF/, ''));

    // Auto-detect SRT format if user accidentally drops an .srt file
    if (/\d{2}:\d{2}:\d{2}[,\.]\d{3}\s*-->\s*\d{2}:\d{2}:\d{2}[,\.]\d{3}/.test(cleanTxt)) {
      return parseSRT(cleanTxt);
    }

    const meta = { title: '', artist: '', album: '', offsetMs: 0 };
    const out = [];

    for (const raw of cleanTxt.split(/\r?\n/)) {
      const mTi = raw.match(/^\s*\[ti:(.*?)\]\s*$/i);
      if (mTi) { meta.title = mTi[1].trim(); continue; }
      const mAr = raw.match(/^\s*\[ar:(.*?)\]\s*$/i);
      if (mAr) { meta.artist = mAr[1].trim(); continue; }
      const mAl = raw.match(/^\s*\[al:(.*?)\]\s*$/i);
      if (mAl) { meta.album = mAl[1].trim(); continue; }
      const mOf = raw.match(/^\s*\[offset:\s*([+-]?\d+)\s*\]\s*$/i);
      if (mOf) { meta.offsetMs = parseInt(mOf[1], 10) || 0; continue; }

      // 1) Native NetEase YRC / QQ QRC word-by-word millisecond format:
      //    YRC: [28160,3100](28160,640,0)Clear (28800,520,0)blue (29320,1180,0)water
      //    QRC: [28160,3100]Clear(28160,640) blue(28800,520) water(29320,1180)
      const yrcLine = raw.match(/^\s*\[(\d+),(\d+)\](.+)$/);
      if (yrcLine) {
        const lineStartSec = (+yrcLine[1]) / 1000;
        const lineEndSec = ((+yrcLine[1]) + (+yrcLine[2])) / 1000;
        const payload = yrcLine[3].replace(/[\u00A0\u2000-\u200B\u202F\u205F\u3000]/g, ' ');
        const yrcWords = [];
        const yrcTimes = [];
        if (/\(\d+,\d+(?:,\d+)?\)/.test(payload)) {
          const pushYrcChunk = (rawSeg, ts) => {
            if (!rawSeg) return;
            const startsSpace = /^\s/.test(rawSeg);
            const endsSpace = /\s$/.test(rawSeg);
            const seg = rawSeg.trim();
            if (!seg) {
              prevEndedWithSpace = true;
              return;
            }
            const isPunctOnly = /^[,.;:!?'"\-\u2014\u2013\u2026，。！？、；：）》】」』]+$/.test(seg);
            const prev = yrcWords.length ? yrcWords[yrcWords.length - 1] : '';
            const prevIsCjk = prev && CJK_RE.test(prev);
            const curIsCjk = CJK_RE.test(seg);
            // Attach standalone punctuation OR non-space-separated Latin syllable/hyphen fragments (e.g. "view"+"-"+"oh"+",")
            if (yrcWords.length && (isPunctOnly || (!prevEndedWithSpace && !startsSpace && !prevIsCjk && !curIsCjk))) {
              yrcWords[yrcWords.length - 1] += seg;
            } else if (curIsCjk && !/\s+/.test(seg)) {
              yrcWords.push(seg);
              yrcTimes.push(ts);
            } else {
              for (const tk of seg.split(/\s+/).filter(Boolean)) {
                yrcWords.push(tk);
                yrcTimes.push(ts);
              }
            }
            prevEndedWithSpace = endsSpace;
          };
          let prevEndedWithSpace = true;
          // Try YRC: (startMs,durMs[,flag])text
          const yrcMatches = [...payload.matchAll(/\((\d+),(\d+)(?:,\d+)?\)([^(\r\n]+)/g)];
          if (yrcMatches.length) {
            for (const mm of yrcMatches) {
              pushYrcChunk(mm[3], (+mm[1]) / 1000);
            }
          } else {
            // Try QRC: text(startMs,durMs)
            const qrcMatches = [...payload.matchAll(/([^(\r\n]+)\((\d+),(\d+)\)/g)];
            for (const mm of qrcMatches) {
              pushYrcChunk(mm[1], (+mm[2]) / 1000);
            }
          }
        }
        if (yrcWords.length) {
          const joined = CJK_RE.test(yrcWords.join('')) ? yrcWords.join('') : yrcWords.join(' ');
          if (!opts.filterCredits || !CREDIT_RE.test(joined)) {
            out.push({
              t: Math.max(0, lineStartSec),
              endHint: lineEndSec > lineStartSec ? lineEndSec : undefined,
              text: joined,
              wt: yrcTimes,
              explicitWords: yrcWords
            });
          }
          continue;
        }
      }

      // Support both [mm:ss.xx] / [mm:ss.xxx] and colon-ms [mm:ss:xx] tags (QQ/Kugou/NetEase)
      const tags = [...raw.matchAll(/\[(\d+):(\d+)(?:[\.:](\d+))?\]/g)];
      if (!tags.length) continue;

      let body = raw
        .replace(/\[[^\]]*\]/g, '')
        .replace(/[\u00A0\u2000-\u200B\u202F\u205F\u3000]/g, ' ')
        .replace(/\\n/g, '\n');
      let wt = null;
      let explicitWords = null;

      if (/<\d+:\d+(?:[\.:]\d+)?>/.test(body)) {
        wt = [];
        explicitWords = [];
        body.replace(/<(\d+):(\d+)(?:[\.:](\d+))?>([^<]*)/g, (_, m, s, frac, w) => {
          const fracSec = frac ? Number('0.' + frac) : 0;
          const ts = (+m) * 60 + (+s) + fracSec;
          const trimmed = w.trim();
          if (!trimmed) return '';
          if (CJK_RE.test(trimmed) && !/\s+/.test(trimmed)) {
            explicitWords.push(trimmed);
            wt.push(ts);
          } else {
            for (const x of trimmed.split(/\s+/).filter(Boolean)) {
              explicitWords.push(x);
              wt.push(ts);
            }
          }
          return '';
        });
        body = explicitWords.join(' ');
        if (!explicitWords.length) { wt = null; explicitWords = null; }
      }

      const text = body.trim();
      if (opts.filterCredits && text && CREDIT_RE.test(text)) continue;

      for (const tag of tags) {
        const fracSec = tag[3] ? Number('0.' + tag[3]) : 0;
        const lineT = (+tag[1]) * 60 + (+tag[2]) + fracSec;
        out.push({
          t: Math.max(0, lineT),
          text,
          wt: wt ? wt.slice() : null,
          explicitWords: explicitWords ? explicitWords.slice() : null
        });
      }
    }

    out.sort((a, b) => a.t - b.t);
    return { meta, rawLines: out };
  }

  function parseSRT(txt) {
    const out = [];
    const blocks = txt.trim().split(/\r?\n\s*\r?\n/);
    const toSec = (h, m, s, ms) => (+h) * 3600 + (+m) * 60 + (+s) + (+ms) / 1000;
    for (const blk of blocks) {
      const lines = blk.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const tIdx = lines.findIndex(l => l.includes('-->'));
      if (tIdx < 0) continue;
      const m = lines[tIdx].match(/(\d{2}):(\d{2}):(\d{2})[,\.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,\.](\d{3})/);
      if (!m) continue;
      const t0 = toSec(m[1], m[2], m[3], m[4]);
      const t1 = toSec(m[5], m[6], m[7], m[8]);
      const text = lines.slice(tIdx + 1).join(' ').replace(/<[^>]+>/g, '').trim();
      if (text) out.push({ t: t0, endHint: t1, text, wt: null, explicitWords: null });
    }
    out.sort((a, b) => a.t - b.t);
    return { meta: { title: '', artist: '', album: '', offsetMs: 0 }, rawLines: out };
  }

  function markSections(lines) {
    const blocks = [];
    let cur = null;
    lines.forEach((L, i) => {
      if (!L.text) { cur = null; return; }
      const prev = lines[i - 1];
      const next = lines[i + 1];
      // Start a new block on time gap > 3.6s OR when entering/exiting a 2+ line repeated chorus run
      const enteringChorus = !!(L.chorus && (!prev || !prev.chorus) && next && next.chorus);
      const exitingChorus = !!(!L.chorus && prev && prev.chorus && cur && cur.lines.length >= 2 && cur.lines.every(x => x.chorus));
      if (!cur || !prev || !prev.text || (L.t - prev.t) > 3.6 || enteringChorus || exitingChorus) {
        cur = { lines: [], start: L.t };
        blocks.push(cur);
      }
      cur.lines.push(L);
      cur.end = L.t;
    });

    const totalT = lines.length ? Math.max(1, lines[lines.length - 1].t) : 1;
    blocks.forEach(b => {
      const c = b.lines.filter(l => l.chorus).length;
      b.type = (c / Math.max(1, b.lines.length)) >= 0.5 ? 'chorus' : 'verse';
    });

    blocks.forEach((b, i) => {
      const n = blocks[i + 1];
      if (b.type === 'chorus' && n && n.type === 'chorus' && (n.start - b.end) < 7 && b.lines.length <= 4) {
        b.type = 'pre';
      }
    });
    blocks.forEach((b, i) => {
      const n = blocks[i + 1];
      if (b.type === 'verse' && n && n.type === 'chorus' && b.lines.length <= 3 && i > 0) {
        b.type = 'pre';
      }
    });

    let seen = 0;
    blocks.forEach(b => {
      if (b.type === 'chorus') seen++;
      b.after = seen;
    });
    for (let i = blocks.length - 1; i >= 0; i--) {
      const b = blocks[i];
      if (b.type !== 'chorus' && b.after >= 2 && b.start > totalT * 0.5) {
        b.type = 'bridge';
        break;
      }
    }

    const num = {};
    blocks.forEach(b => {
      num[b.type] = (num[b.type] || 0) + 1;
      b.num = num[b.type];
      b.lines.forEach((L, k) => {
        L.sec = {
          type: b.type,
          num: b.num,
          i: k,
          n: b.lines.length,
          start: b.start,
          end: b.end
        };
      });
    });
  }

  /**
   * Prepare parsed lines into full structured lyric events with end times, words,
   * word timestamps, adlibs, chorus/verse sections, and instrumental breaks.
   */
  function prepLines(rawLines, options) {
    const opts = Object.assign({
      dropTrans: false,
      insertBreaks: true,
      suppressedBreaks: null,
      defaultTailDur: 3.8,
      offsetSec: 0
    }, options);

    let lines = rawLines.map(l => ({
      ...l,
      t: Math.max(0, l.t + opts.offsetSec),
      endHint: l.endHint != null ? Math.max(0.2, l.endHint + opts.offsetSec) : null,
      wt: l.wt ? l.wt.map(x => Math.max(0, x + opts.offsetSec)) : null
    }));

    if (opts.dropTrans) {
      lines = dropTranslations(lines);
    }

    // Merge near-simultaneous lines (<0.35s) unless translations were kept deliberately or line was manually added/edited
    const src = [];
    for (const L0 of lines) {
      const pv = src[src.length - 1];
      if (pv && L0.text && pv.text && !pv.inst && !L0.manual && !pv.manual && (L0.t - pv.t) < 0.35) {
        pv.text = pv.text + ' ' + L0.text;
        pv.wt = (pv.wt && L0.wt) ? pv.wt.concat(L0.wt) : null;
        pv.explicitWords = (pv.explicitWords && L0.explicitWords)
          ? pv.explicitWords.concat(L0.explicitWords)
          : null;
        continue;
      }
      src.push({ ...L0 });
    }

    const out = [];
    for (let idx = 0; idx < src.length; idx++) {
      const L0 = src[idx];
      let L = { ...L0 };

      // Extract ad-libs inside () or （） without eating manual \n line breaks
      const ad = [...(L.text || '').matchAll(/[(\（]([^)\）]+)[)\）]/g)]
        .map(m => m[1].trim()).filter(Boolean);
      if (ad.length) {
        const rest = L.text.replace(/[ \t]*[(\（][^)\）]*[)\）][ \t]*/g, ' ').replace(/[ \t]*\n[ \t]*/g, '\n').trim();
        if (rest) {
          L.text = rest;
          L.adlib = ad.join(' · ');
          if (L.wt && L.explicitWords) {
            const restFlat = rest.replace(/\s+/g, '');
            const expFlat = L.explicitWords.join('').replace(/\s+/g, '');
            if (expFlat !== restFlat) { L.wt = null; L.explicitWords = null; }
          } else if (L.wt) {
            L.wt = null; L.explicitWords = null;
          }
        } else {
          L.text = ad.join(' ');
          L.adlibOnly = true;
        }
      }

      const w = (L.explicitWords && L.explicitWords.length) ? L.explicitWords : tokenize(L.text || '');
      // Only split truly extra-long lines (> 20 words) so standard 15-20 word lyrics stay intact with exact LRC bounds!
      if (w.length > 20) {
        const h = Math.ceil(w.length / 2);
        const nxt = src[idx + 1];
        const rawGap = nxt ? Math.max(0.8, nxt.t - L.t) : 6.0;
        const wMetaSplit = estimateWordWeights(w);
        const paceMulSplit = opts.bpm ? Math.max(0.82, Math.min(1.55, 105 / Math.max(60, opts.bpm))) : 1.0;
        let spokenDur = Math.min(rawGap, Math.max(3.2, (wMetaSplit.totalSyllables * 0.44 + wMetaSplit.totalPauseW * 0.30 + 0.8) * paceMulSplit));
        if (opts.audio && !opts.audio.synthetic && typeof opts.audio.detectPhraseVocalEnd === 'function' && nxt) {
          const acEnd = opts.audio.detectPhraseVocalEnd(L.t, nxt.t, Math.min(spokenDur * 0.75, 3.0));
          if (Number.isFinite(acEnd) && acEnd > L.t + 1.0) spokenDur = Math.min(rawGap, Math.max(spokenDur * 0.85, acEnd - L.t));
        }
        let firstW = 0, totalW = 0;
        for (let wi = 0; wi < w.length; wi++) {
          const wtVal = wMetaSplit.speakW[wi] + wMetaSplit.pauseW[wi];
          totalW += wtVal;
          if (wi < h) firstW += wtVal;
        }
        const tMid = (L.wt && L.wt.length === w.length)
          ? L.wt[h]
          : L.t + spokenDur * (firstW / Math.max(1, totalW));
        const sep = ' ';
        out.push({
          ...L,
          text: w.slice(0, h).join(sep),
          explicitWords: w.slice(0, h),
          wt: (L.wt && L.wt.length === w.length) ? L.wt.slice(0, h) : null
        });
        out.push({
          ...L,
          _uid: L._uid ? L._uid + '__2' : null,
          t: tMid,
          text: w.slice(h).join(sep),
          explicitWords: w.slice(h),
          wt: (L.wt && L.wt.length === w.length) ? L.wt.slice(h) : null,
          adlib: null
        });
        continue;
      }
      out.push(L);
    }

    // Chorus detection (repeated lines)
    const normKey = t => (t || '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').trim();
    const cnt = {};
    for (const L of out) if (L.text) cnt[normKey(L.text)] = (cnt[normKey(L.text)] || 0) + 1;
    for (const L of out) {
      const ws = (L.explicitWords && L.explicitWords.length) ? L.explicitWords : tokenize(L.text || '');
      L.chorus = !!(L.text && cnt[normKey(L.text)] > 1 && ws.length >= 2);
    }
    const seen = {};
    for (const L of out) {
      if (L.text) {
        const k = normKey(L.text);
        L.rep = seen[k] || 0;
        seen[k] = L.rep + 1;
      }
    }

    markSections(out);

    // Insert instrumental breaks ONLY on genuinely long gaps (> 10.5s) AFTER the full sung phrase & sustains finish!
    // Never hard-cap long lyrics at 6s; uses real audio vocal-end detection when loaded + syllable/pause/BPM estimate.
    const suppressedBreakSet = (Array.isArray(opts.suppressedBreaks) && opts.suppressedBreaks.length)
      ? new Set(opts.suppressedBreaks)
      : null;
    const fin = [];
    out.forEach((L, i) => {
      fin.push(L);
      const n = out[i + 1];
      if (opts.insertBreaks && L.text && n && (n.t - L.t) > 10.5) {
        const gapSpan = n.t - L.t;
        const ws = (L.explicitWords && L.explicitWords.length) ? L.explicitWords : tokenize(L.text);
        let said;
        if (L.endHint != null) {
          said = Math.max(0.5, L.endHint - L.t);
        } else {
          const wMeta = estimateWordWeights(ws);
          const paceMul = opts.bpm ? Math.max(0.82, Math.min(1.55, 105 / Math.max(60, opts.bpm))) : 1.0;
          const lingSaid = Math.max(4.0, (wMeta.totalSyllables * 0.50 + wMeta.totalPauseW * 0.40 + 2.0) * paceMul);
          if (opts.audio && !opts.audio.synthetic && typeof opts.audio.detectPhraseVocalEnd === 'function') {
            const acEnd = opts.audio.detectPhraseVocalEnd(L.t, n.t, Math.min(lingSaid * 0.72, 3.2));
            said = Math.max(lingSaid * 0.85, acEnd - L.t);
          } else {
            said = lingSaid;
          }
          said = Math.min(gapSpan - 0.5, said);
        }
        // Only insert an instrumental break when >= 2.6s of real silence remains AFTER the lyric finishes!
        if (L.t + said < n.t - 2.6) {
          const breakKey = 't:' + Math.round(Math.max(0, L.t - opts.offsetSec) * 100);
          if (!(suppressedBreakSet && suppressedBreakSet.has(breakKey))) {
            fin.push({ t: L.t + said, text: '', inst: true, sec: null, _breakKey: breakKey, _afterUid: L._uid || null });
          }
        }
      }
    });

    // Attach final end time, words, word times, and contextual metadata
    for (let i = 0; i < fin.length; i++) {
      const L = fin[i];
      const prev = fin[i - 1];
      const next = fin[i + 1];
      L.id = i;
      L._hasEndHint = L.endHint != null;
      if (!L.text || L.inst) {
        // Empty timestamp markers / instrumental gaps must NEVER overlap the next lyric line or drag past song end!
        L.end = next ? Math.max(L.t, next.t) : (L.t + 0.1);
        L.dur = Math.max(0, L.end - L.t);
      } else {
        L.end = L.endHint != null
          ? Math.max(L.t + 0.35, L.endHint)
          : (next ? Math.max(L.t + 0.25, next.t) : L.t + opts.defaultTailDur);
        L.dur = Math.max(0.25, L.end - L.t);
      }
      const parsedManual = L.text ? parseManualLineGroups(L.text) : { words: [], manualGroups: null };
      L.words = L.text
        ? ((L.explicitWords && L.explicitWords.length && !parsedManual.manualGroups) ? L.explicitWords.slice() : parsedManual.words)
        : [];
      L.manualGroups = parsedManual.manualGroups;
      L.hasWordTimes = !!(L.text && L.wt && L.wt.length === L.words.length);
      L.wordTimes = L.text
        ? (L.hasWordTimes ? L.wt.slice() : wordTimes(L.words, L.t, L.end))
        : [];
      L.isCJK = CJK_RE.test(L.text || '');
      L.isRTL = RTL_RE.test(L.text || '');

      const gapBefore = i === 0 || !prev.text || (L.t - prev.t) > 3.2;
      const gapAfter = !next || !next.text || (next.t - L.t) > 4.5;
      let st = i;
      while (st > 0 && fin[st - 1].text && (fin[st].t - fin[st - 1].t) <= 3.2) st--;
      L.ctx = {
        i,
        first: gapBefore && !gapAfter,
        last: gapAfter && !gapBefore,
        k: i - st,
        dur: L.dur,
        chorus: !!L.chorus,
        rep: L.rep || 0,
        adlib: L.adlib || null,
        adlibOnly: !!L.adlibOnly,
        text: L.text || ''
      };
    }

    return fin;
  }

  function formatTime(sec) {
    const s = Math.max(0, sec || 0);
    const m = Math.floor(s / 60);
    const rem = (s - m * 60).toFixed(2).padStart(5, '0');
    return `${String(m).padStart(2, '0')}:${rem}`;
  }

  function parseTimeInput(raw) {
    if (raw == null) return NaN;
    const cleaned = String(raw)
      .trim()
      .replace(/：/g, ':')
      .replace(/[，。]/g, '.')
      .replace(/[sS秒]+$/, '')
      .trim();
    if (!cleaned) return NaN;
    if (cleaned.includes(':')) {
      const parts = cleaned.split(':').map(p => Number(p.trim()));
      if (parts.some(n => !Number.isFinite(n) || n < 0)) return NaN;
      let sec = NaN;
      if (parts.length === 2) sec = parts[0] * 60 + parts[1];
      else if (parts.length === 3) sec = parts[0] * 3600 + parts[1] * 60 + parts[2];
      return Number.isFinite(sec) && sec >= 0 ? Math.round(sec * 100) / 100 : NaN;
    }
    const sec = Number(cleaned);
    return Number.isFinite(sec) && sec >= 0 ? Math.round(sec * 100) / 100 : NaN;
  }

  function serializeLRC(rawLines, meta = {}) {
    const out = [];
    if (meta && meta.title) out.push(`[ti:${meta.title}]`);
    if (meta && meta.artist) out.push(`[ar:${meta.artist}]`);
    if (meta && meta.album) out.push(`[al:${meta.album}]`);
    if (meta && meta.offsetMs) out.push(`[offset:${Math.round(meta.offsetMs)}]`);
    const sorted = (rawLines || []).slice().sort((a, b) => (a.t || 0) - (b.t || 0));
    for (const L of sorted) {
      const tTag = `[${formatTime(L.t || 0)}]`;
      if (L.wt && L.explicitWords && L.wt.length === L.explicitWords.length && L.wt.length > 0) {
        const body = L.explicitWords.map((w, i) => `<${formatTime(L.wt[i])}>${w}`).join(' ');
        out.push(tTag + body);
      } else {
        out.push(tTag + String(L.text || '').replace(/\r?\n/g, '\\n'));
      }
    }
    return out.join('\n');
  }

  global.KLParser = {
    CJK_RE,
    RTL_RE,
    hashStr,
    seeded,
    tokenize,
    parseManualLineGroups,
    countWordSyllables,
    estimateWordWeights,
    wordTimes,
    parseLRC,
    prepLines,
    formatTime,
    parseTimeInput,
    serializeLRC
  };
})(window);
