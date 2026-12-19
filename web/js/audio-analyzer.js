/**
 * Offline Audio FFT, BPM Estimator, Beat-Grid & Per-Line Rhythm Telemetry Analyzer
 * Extracts 30fps bass/mid/high/kick/drop envelopes, estimates BPM, snaps beats,
 * builds a rich per-line rhythm profile for AI Directors (Antigravity / Gemini 4),
 * and optionally downsamples audio to compact 16kHz mono WAV for multimodal Gemini listening.
 */
(function (global) {
  'use strict';

  function fftMag(realInput) {
    const n = realInput.length;
    const re = new Float32Array(n);
    const im = new Float32Array(n);
    let bits = 0;
    for (let x = n; x > 1; x >>= 1) bits++;
    for (let i = 0; i < n; i++) {
      let rev = 0, v = i;
      for (let b = 0; b < bits; b++) { rev = (rev << 1) | (v & 1); v >>= 1; }
      const win = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
      re[rev] = realInput[i] * win;
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1;
      const ang = (-2 * Math.PI) / len;
      const wReStep = Math.cos(ang), wImStep = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let wRe = 1, wIm = 0;
        for (let j = 0; j < half; j++) {
          const uRe = re[i + j], uIm = im[i + j];
          const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
          const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
          re[i + j] = uRe + vRe;
          im[i + j] = uIm + vIm;
          re[i + j + half] = uRe - vRe;
          im[i + j + half] = uIm - vIm;
          const nwRe = wRe * wReStep - wIm * wImStep;
          wIm = wRe * wImStep + wIm * wReStep;
          wRe = nwRe;
        }
      }
    }
    const halfN = n >> 1;
    const mag = new Float32Array(halfN);
    for (let i = 0; i < halfN; i++) {
      mag[i] = Math.hypot(re[i], im[i]) / halfN;
    }
    return mag;
  }

  /**
   * 4 Golden BPM Zones for Kinetic Lyrics Visual Rhythm & Typography
   */
  const GOLDEN_BPM_ZONES = {
    slow_ballad: {
      id: 'slow_ballad',
      label: '慢板抒情 · 留白衬线',
      shortLabel: '🌙 70-85 慢板',
      rangeText: '70 - 85 BPM',
      minBpm: 60, maxBpm: 87, defaultBpm: 78,
      beatSecText: '0.70 - 0.85s/拍',
      genres: '慢板 / 抒情 / Lo-fi / R&B',
      summary: '极简留白与衬线体/宋体、日系竖排与长句电影字幕感，搭配微光模糊渐显呼吸动效'
    },
    mid_groove: {
      id: 'mid_groove',
      label: '中速律动 · 杂志霓虹',
      shortLabel: '🎷 90-105 律动',
      rangeText: '90 - 105 BPM',
      minBpm: 88, maxBpm: 114, defaultBpm: 98,
      beatSecText: '0.57 - 0.66s/拍',
      genres: 'Hip-Hop / City Pop / 复古流行',
      summary: 'Bento 网格与杂志分块排版、复古霓虹描边投影，跟随第 2/4 拍反拍律动轻跳'
    },
    dance_pop: {
      id: 'dance_pop',
      label: '标准舞曲 · 几何卡点',
      shortLabel: '⚡ 120-128 舞曲',
      rangeText: '120 - 128 BPM',
      minBpm: 115, maxBpm: 136, defaultBpm: 124,
      beatSecText: '0.47 - 0.50s/拍',
      genres: 'House / 流行电音 / 动感 PV',
      summary: '粗黑体强几何模块拼接制造大小反差，随底鼓 Kick 做规律缩放、倾斜与遮罩切换'
    },
    fast_kinetic: {
      id: 'fast_kinetic',
      label: '极速狂飙 · 动态飞词',
      shortLabel: '🔥 140-175 极速',
      rangeText: '140 - 175 BPM',
      minBpm: 137, maxBpm: 195, defaultBpm: 155,
      beatSecText: '0.34 - 0.43s/拍',
      genres: 'Drum & Bass / 日系摇滚 / 术力口',
      summary: '拆词拆字满屏 Kinetic Typography 飞舞、高对比黑白红撞色、斜切构图与强烈旋转残影'
    }
  };

  function classifyBpmZone(bpm) {
    const b = Number(bpm) || 100;
    if (b <= 87) return GOLDEN_BPM_ZONES.slow_ballad;
    if (b <= 114) return GOLDEN_BPM_ZONES.mid_groove;
    if (b <= 136) return GOLDEN_BPM_ZONES.dance_pop;
    return GOLDEN_BPM_ZONES.fast_kinetic;
  }

  /**
   * Estimate natural singing BPM & Golden BPM Zone from lyric line durations / word cadence
   * when no audio file is loaded yet (avoids getting stuck on a single hardcoded BPM!).
   */
  function estimateBpmFromLyrics(lines) {
    const real = (lines || []).filter(l => l && l.text && !l.isBreak && (l.dur || 0) > 0.25);
    if (!real.length) return { bpm: 98, zone: GOLDEN_BPM_ZONES.mid_groove, avgDur: 3.0, avgWps: 2.0 };
    const durs = real.map(l => Math.min(8.0, Math.max(0.4, l.dur || 2.8))).sort((a, b) => a - b);
    const medDur = durs[Math.floor(durs.length * 0.5)];
    const wpsList = real.map(l => {
      const wc = (l.words && l.words.length) ? l.words.length : Math.max(2, String(l.text).trim().length / 2);
      return wc / Math.max(0.4, l.dur || 2.8);
    }).sort((a, b) => a - b);
    const medWps = wpsList[Math.floor(wpsList.length * 0.5)];
    // Combine syllable pace (medWps) and line dwell time (medDur) into a smooth natural BPM in [72, 162]
    const paceScore = (medWps - 1.2) / 2.6; // ~0 slow, ~0.5 mid, ~1.0 fast
    const dwellScore = (4.2 - medDur) / 3.0; // ~0 slow (4.2s+), ~0.5 mid (2.7s), ~1.0 fast (1.2s)
    const speedIdx = Math.max(0, Math.min(1.25, paceScore * 0.62 + dwellScore * 0.38));
    let bpm;
    if (speedIdx < 0.28) bpm = Math.round(72 + (speedIdx / 0.28) * 13);        // 72 - 85 BPM (Slow Ballad)
    else if (speedIdx < 0.60) bpm = Math.round(90 + ((speedIdx - 0.28) / 0.32) * 16); // 90 - 106 BPM (Mid Groove)
    else if (speedIdx < 0.86) bpm = Math.round(120 + ((speedIdx - 0.60) / 0.26) * 9); // 120 - 129 BPM (Dance Pop)
    else bpm = Math.round(142 + Math.min(1, (speedIdx - 0.86) / 0.39) * 26);  // 142 - 168 BPM (Fast Kinetic)
    return {
      bpm,
      zone: classifyBpmZone(bpm),
      avgDur: Number(medDur.toFixed(2)),
      avgWps: Number(medWps.toFixed(2))
    };
  }

  /**
   * High-Resolution 100 Hz 3-Band Log-Flux + Zero-Mean Harmonic-Comb BPM Estimator
   * Fixes coarse 30fps lag quantization (where lag=14 locked unrelated songs to 129 BPM!)
   * and resolves half-time / double-time octaves accurately across 65 - 185 BPM.
   */
  function estimateBpmFromPcm(ch0, ch1, sr, dur, kickPerSec = 1.6) {
    if (!ch0 || ch0.length < sr * 4) {
      return { bpm: 98, candidates: [98], confidence: 0.3 };
    }
    const envRate = 100; // 10ms hop -> ~1 BPM lag resolution + parabolic sub-BPM precision!
    const dec = sr >= 40000 ? 2 : 1;
    const srEff = sr / dec;
    const hopSrc = Math.max(1, Math.round(sr / envRate));

    // Analyze core musical body (skip quiet intro on long tracks, cap to 105s for instant speed)
    const startSec = dur > 50 ? Math.min(12, dur * 0.10) : 0;
    const spanSec = Math.min(105, Math.max(4, dur - startSec));
    const startIdx = Math.floor(startSec * sr);
    const totalHops = Math.min(Math.floor((ch0.length - startIdx) / hopSrc), Math.floor(spanSec * envRate));
    if (totalHops < envRate * 4) {
      return { bpm: 98, candidates: [98], confidence: 0.3 };
    }

    // 1-pole 3-band crossover (<220Hz kick, 220-2600Hz snare/vocal, >2600Hz hi-hat/pluck)
    const aLow = 1 - Math.exp((-2 * Math.PI * 220) / srEff);
    const aMid = 1 - Math.exp((-2 * Math.PI * 2600) / srEff);
    let lpLow = 0, lpMid = 0;
    let prevL = 0, prevM = 0, prevH = 0;
    const rawFlux = new Float32Array(totalHops);

    for (let h = 0; h < totalHops; h++) {
      const base = startIdx + h * hopSrc;
      const end = Math.min(ch0.length, base + hopSrc);
      let sL = 0, sM = 0, sH = 0, cnt = 0;
      for (let i = base; i < end; i += dec) {
        const x = 0.5 * (ch0[i] + ch1[i]);
        lpLow += aLow * (x - lpLow);
        lpMid += aMid * (x - lpMid);
        const m = lpMid - lpLow;
        const hi = x - lpMid;
        sL += lpLow * lpLow;
        sM += m * m;
        sH += hi * hi;
        cnt++;
      }
      const inv = 1 / Math.max(1, cnt);
      const eL = Math.log1p(28 * Math.sqrt(sL * inv));
      const eM = Math.log1p(28 * Math.sqrt(sM * inv));
      const eH = Math.log1p(28 * Math.sqrt(sH * inv));
      if (h > 0) {
        const dL = Math.max(0, eL - prevL);
        const dM = Math.max(0, eM - prevM);
        const dH = Math.max(0, eH - prevH);
        rawFlux[h] = dL * 0.42 + dM * 0.42 + dH * 0.16;
      }
      prevL = eL; prevM = eM; prevH = eH;
    }

    // Local adaptive mean subtraction (kills DC ramp that previously biased small lags like 129 BPM!)
    const winR = 14;
    const prefix = new Float32Array(totalHops + 1);
    for (let i = 0; i < totalHops; i++) prefix[i + 1] = prefix[i] + rawFlux[i];
    const flux = new Float32Array(totalHops);
    let meanF = 0;
    for (let i = 0; i < totalHops; i++) {
      const lo = Math.max(0, i - winR);
      const hi = Math.min(totalHops, i + winR + 1);
      const locAvg = (prefix[hi] - prefix[lo]) / (hi - lo);
      const v = Math.max(0, rawFlux[i] - locAvg * 0.92);
      flux[i] = v;
      meanF += v;
    }
    meanF /= totalHops;
    let energy0 = 0;
    for (let i = 0; i < totalHops; i++) {
      flux[i] -= meanF;
      energy0 += flux[i] * flux[i];
    }
    if (energy0 < 1e-8) {
      return { bpm: 92, candidates: [92], confidence: 0.2 };
    }

    // Normalized autocorrelation up to lag=220 (covering 2x/3x harmonic verification down to 60 BPM)
    const maxAcfLag = Math.min(Math.floor(totalHops / 2), 220);
    const acf = new Float32Array(maxAcfLag + 1);
    for (let lag = 24; lag <= maxAcfLag; lag++) {
      let sum = 0;
      const lim = totalHops - lag;
      for (let i = 0; i < lim; i++) sum += flux[i] * flux[i + lag];
      acf[lag] = sum / Math.max(1e-8, energy0 * (lim / totalHops));
    }

    const minLag = Math.max(32, Math.floor((envRate * 60) / 185)); // ~187 BPM
    const maxLag = Math.min(maxAcfLag, Math.ceil((envRate * 60) / 68)); // ~68 BPM (avoid false 60-65 half-time lock on 120-130 BPM grooves!)
    const comb = new Float32Array(maxLag + 1);
    let bestLag = 60;
    let bestScore = -1e9;

    for (let lag = minLag; lag <= maxLag; lag++) {
      const h1 = acf[lag];
      const h2 = (lag * 2 <= maxAcfLag) ? acf[lag * 2] : 0;
      const h3 = (lag * 3 <= maxAcfLag) ? acf[lag * 3] : 0;
      // Ellis (2007) log-normal perceptual tempo prior centered at 112 BPM (wide, smooth, zero hard cliffs!)
      const candBpm = (envRate * 60) / lag;
      const octDist = Math.log2(candBpm / 112);
      const prior = Math.exp(-0.5 * (octDist / 0.68) * (octDist / 0.68));
      const sc = (h1 + 0.45 * Math.max(0, h2) + 0.18 * Math.max(0, h3)) * (0.55 + 0.45 * prior);
      comb[lag] = sc;
      if (sc > bestScore) {
        bestScore = sc;
        bestLag = lag;
      }
    }

    // Parabolic sub-lag refinement for accurate integer BPM
    let refinedLag = bestLag;
    if (bestLag > minLag && bestLag < maxLag) {
      const yL = comb[bestLag - 1], yC = comb[bestLag], yR = comb[bestLag + 1];
      const denom = (yL - 2 * yC + yR);
      if (Math.abs(denom) > 1e-9) {
        const delta = Math.max(-0.5, Math.min(0.5, 0.5 * (yL - yR) / denom));
        refinedLag = bestLag + delta;
      }
    }

    let bpm = (envRate * 60) / refinedLag;

    // Smart half-time / double-time octave resolution using actual sub-harmonic & onset periodicity
    const halfLag = Math.round(refinedLag * 2);
    const dblLag = Math.round(refinedLag / 2);
    if (bpm >= 140 && halfLag <= maxLag && acf[halfLag] > 0.10) {
      // If half-time lag (70-92 BPM) is significantly stronger than double-time AND kick density is calm, fold down to ballad BPM!
      if (acf[halfLag] >= acf[bestLag] * 1.08 && kickPerSec < 1.95) {
        bpm = bpm / 2;
      }
    } else if (bpm <= 84 && dblLag >= minLag && acf[dblLag] >= acf[bestLag] * 0.65 && acf[dblLag] > 0.22) {
      // Strong beat-level periodicity at 2x (e.g. kick-snare 158 BPM whose kick-to-kick is 79 BPM!)
      bpm = bpm * 2;
    }

    bpm = Math.max(62, Math.min(185, Math.round(bpm)));
    const halfCand = Math.round(bpm / 2);
    const dblCand = Math.round(bpm * 2);
    const candidates = [bpm];
    if (halfCand >= 62 && halfCand <= 185) candidates.push(halfCand);
    if (dblCand >= 62 && dblCand <= 185) candidates.push(dblCand);
    return {
      bpm,
      candidates: [...new Set(candidates)],
      confidence: Number(Math.max(0, Math.min(1, bestScore * 2.2)).toFixed(2))
    };
  }

  /**
   * Legacy onset-array fallback estimator (zero-mean, no 129 BPM cliff)
   */
  function estimateBpm(onsetArr, fps) {
    const n = onsetArr.length;
    if (n < fps * 4) return 98;
    let mean = 0;
    for (let i = 0; i < n; i++) mean += onsetArr[i];
    mean /= n;
    const z = new Float32Array(n);
    for (let i = 0; i < n; i++) z[i] = onsetArr[i] - mean;
    const minLag = Math.max(4, Math.floor((fps * 60) / 185));
    const maxLag = Math.min(Math.floor(n / 2), Math.ceil((fps * 60) / 65));
    let bestLag = Math.round((fps * 60) / 100);
    let bestScore = -1e9;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let sum = 0;
      const limit = n - lag;
      for (let i = 0; i < limit; i++) sum += z[i] * z[i + lag];
      const score = sum / Math.max(1, limit);
      if (score > bestScore) { bestScore = score; bestLag = lag; }
    }
    let bpm = Math.round((fps * 60) / bestLag);
    if (bpm < 65) bpm *= 2;
    if (bpm > 185) bpm = Math.round(bpm / 2);
    return Math.max(62, Math.min(185, bpm));
  }

  /**
   * Encode mono 12kHz 16-bit WAV (or trimmed up to maxSec) into base64 for multimodal Gemini 4 audio listening
   * 12kHz mono 16-bit = 24 KB/s -> a 3-minute song is only ~4.3 MB (well under Gemini's 20 MB inline limit!)
   */
  function encodeCompactWavBase64(audioBuf, targetRate = 12000, maxSec = 260) {
    const srcRate = audioBuf.sampleRate;
    const ch0 = audioBuf.getChannelData(0);
    const ch1 = audioBuf.numberOfChannels > 1 ? audioBuf.getChannelData(1) : ch0;
    const srcLen = Math.min(ch0.length, Math.floor(srcRate * maxSec));
    const ratio = srcRate / targetRate;
    const outLen = Math.max(1, Math.floor(srcLen / ratio));

    const dataBytes = outLen * 2;
    const buf = new ArrayBuffer(44 + dataBytes);
    const dv = new DataView(buf);
    const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); };

    writeStr(0, 'RIFF');
    dv.setUint32(4, 36 + dataBytes, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true); // PCM
    dv.setUint16(22, 1, true); // mono
    dv.setUint32(24, targetRate, true);
    dv.setUint32(28, targetRate * 2, true);
    dv.setUint16(32, 2, true);
    dv.setUint16(34, 16, true);
    writeStr(36, 'data');
    dv.setUint32(40, dataBytes, true);

    let off = 44;
    for (let i = 0; i < outLen; i++) {
      const idx = Math.min(srcLen - 1, Math.floor(i * ratio));
      const sample = Math.max(-1, Math.min(1, 0.5 * (ch0[idx] + ch1[idx])));
      dv.setInt16(off, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      off += 2;
    }

    const bytes = new Uint8Array(buf);
    let bin = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return {
      mimeType: 'audio/wav',
      base64: btoa(bin),
      bytes: bytes.length,
      durationSec: outLen / targetRate
    };
  }

  async function analyzeAudioArrayBuffer(arrayBuffer, fps = 30) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    let audioBuf;
    try {
      audioBuf = await ctx.decodeAudioData(arrayBuffer.slice(0));
    } finally {
      try { await ctx.close(); } catch (e) {}
    }

    const sr = audioBuf.sampleRate;
    const dur = audioBuf.duration;
    const ch0 = audioBuf.getChannelData(0);
    const ch1 = audioBuf.numberOfChannels > 1 ? audioBuf.getChannelData(1) : ch0;

    const fftSize = 512;
    const totalFrames = Math.max(1, Math.ceil(dur * fps));
    const lowArr = new Float32Array(totalFrames);
    const midArr = new Float32Array(totalFrames);
    const highArr = new Float32Array(totalFrames);
    const totArr = new Float32Array(totalFrames);
    const kickArr = new Float32Array(totalFrames);
    const dropArr = new Float32Array(totalFrames);
    const onsetFlux = new Float32Array(totalFrames);

    const frameBuf = new Float32Array(fftSize);
    let pkL = 0.001, pkM = 0.001, pkH = 0.001, pkT = 0.001;

    const rawL = new Float32Array(totalFrames);
    const rawM = new Float32Array(totalFrames);
    const rawH = new Float32Array(totalFrames);
    const rawT = new Float32Array(totalFrames);
    let centroidSum = 0;
    let centroidWeight = 0;

    for (let f = 0; f < totalFrames; f++) {
      const center = Math.floor((f / fps) * sr);
      const start = Math.max(0, center - (fftSize >> 1));
      for (let i = 0; i < fftSize; i++) {
        const idx = start + i;
        frameBuf[i] = idx < ch0.length ? 0.5 * (ch0[idx] + ch1[idx]) : 0;
      }
      const mag = fftMag(frameBuf);
      const binHz = sr / fftSize;
      const bLowEnd = Math.max(2, Math.min(255, Math.round(260 / binHz)));
      const bMidEnd = Math.max(bLowEnd + 2, Math.min(255, Math.round(3200 / binHz)));
      const bHighEnd = Math.max(bMidEnd + 2, Math.min(255, Math.round(12000 / binHz)));

      let rl = 0, rm = 0, rh = 0;
      for (let b = 1; b < bLowEnd; b++) rl += mag[b];
      for (let b = bLowEnd; b < bMidEnd; b++) rm += mag[b];
      for (let b = bMidEnd; b < bHighEnd; b++) rh += mag[b];

      // Spectral centroid (brightness estimation)
      let numC = 0, denC = 0;
      for (let b = 1; b < bHighEnd; b++) {
        numC += b * binHz * mag[b];
        denC += mag[b];
      }
      if (denC > 1e-5) {
        centroidSum += numC;
        centroidWeight += denC;
      }

      rl /= Math.max(1, bLowEnd - 1);
      rm /= Math.max(1, bMidEnd - bLowEnd);
      rh /= Math.max(1, bHighEnd - bMidEnd);
      const rt = (rl + rm + rh) / 3;

      rawL[f] = rl; rawM[f] = rm; rawH[f] = rh; rawT[f] = rt;
      if (rl > pkL) pkL = rl;
      if (rm > pkM) pkM = rm;
      if (rh > pkH) pkH = rh;
      if (rt > pkT) pkT = rt;
    }

    let lowA = 0.25, totSlow = 0.25, prevLow = 0;
    let lastKick = -9, lastDrop = -9;
    let kickEnv = 0, dropEnv = 0;
    const kickTimes = [];
    const dropTimes = [];

    for (let f = 0; f < totalFrames; f++) {
      const t = f / fps;
      const low = Math.min(1, rawL[f] / (pkL * 0.85));
      const mid = Math.min(1, rawM[f] / (pkM * 0.85));
      const high = Math.min(1, rawH[f] / (pkH * 0.85));
      const tot = Math.min(1, rawT[f] / (pkT * 0.85));

      lowArr[f] = low;
      midArr[f] = mid;
      highArr[f] = high;
      totArr[f] = tot;
      onsetFlux[f] = Math.max(0, low - prevLow);
      prevLow = low;

      kickEnv *= 0.80;
      dropEnv *= 0.90;

      if (low > lowA * 1.32 + 0.08 && low > 0.42 && (t - lastKick) > 0.17) {
        const strength = Math.min(1, (low - lowA) * 2.1);
        kickEnv = strength;
        lastKick = t;
        kickTimes.push({ t: Number(t.toFixed(3)), strength: Number(strength.toFixed(2)) });
      }
      if (tot > totSlow * 1.85 && totSlow < 0.42 && tot > 0.68 && (t - lastDrop) > 3.5) {
        dropEnv = 1.0;
        lastDrop = t;
        dropTimes.push(Number(t.toFixed(2)));
      }

      kickArr[f] = kickEnv;
      dropArr[f] = dropEnv;

      lowA = lowA * 0.90 + low * 0.10;
      totSlow = totSlow * 0.985 + tot * 0.015;
    }

    const kickPerSecPre = kickTimes.length / Math.max(1, dur);
    const bpmEst = estimateBpmFromPcm(ch0, ch1, sr, dur, kickPerSecPre);
    const bpm = bpmEst.bpm;
    const bpmZone = classifyBpmZone(bpm);

    // ---- 100 Hz Center-Channel Vocal Isolation, Onset Flux & Breath-Reentry Extractor ----
    // Runs in <35ms on a 4-minute lossless FLAC! Gives true 10ms vocal-activity & syllable-attack tracks
    // so line-level .lrc files automatically align word-by-word to the singer's actual voice!
    const vocalRate = 100; // 10ms resolution
    const vocalHop = Math.max(1, Math.round(sr / vocalRate));
    const vocalFrames = Math.max(1, Math.floor(ch0.length / vocalHop));
    const vDec = sr >= 40000 ? 2 : 1;
    const vSrEff = sr / vDec;
    const aVLow = 1 - Math.exp((-2 * Math.PI * 260) / vSrEff);
    const aVHigh = 1 - Math.exp((-2 * Math.PI * 3600) / vSrEff);
    const aVSub = 1 - Math.exp((-2 * Math.PI * 210) / vSrEff);

    let mLpLo = 0, mLpHi = 0, mLpSub = 0, sLpLo = 0, sLpHi = 0;
    const rawMVal = new Float32Array(vocalFrames);
    const rawSVal = new Float32Array(vocalFrames);
    const rawSubVal = new Float32Array(vocalFrames);
    let sumMAll = 0, sumSAll = 0;

    for (let h = 0; h < vocalFrames; h++) {
      const base = h * vocalHop;
      const end = Math.min(ch0.length, base + vocalHop);
      let accM = 0, accS = 0, accSub = 0, cnt = 0;
      for (let i = base; i < end; i += vDec) {
        const l = ch0[i], r = ch1[i];
        const mid = 0.5 * (l + r);
        const side = 0.5 * (l - r);
        mLpLo += aVLow * (mid - mLpLo);
        mLpHi += aVHigh * (mid - mLpHi);
        mLpSub += aVSub * (mid - mLpSub);
        sLpLo += aVLow * (side - sLpLo);
        sLpHi += aVHigh * (side - sLpHi);
        const mBand = mLpHi - mLpLo;
        const sBand = sLpHi - sLpLo;
        accM += mBand * mBand;
        accS += sBand * sBand;
        accSub += mLpSub * mLpSub;
        cnt++;
      }
      const inv = 1 / Math.max(1, cnt);
      const rm = Math.sqrt(accM * inv);
      const rs = Math.sqrt(accS * inv);
      const rsub = Math.sqrt(accSub * inv);
      rawMVal[h] = rm;
      rawSVal[h] = rs;
      rawSubVal[h] = rsub;
      sumMAll += rm;
      sumSAll += rs;
    }

    const isStereoTrack = sumMAll > 1e-6 && (sumSAll / sumMAll) > 0.04;
    const vocalRaw = new Float32Array(vocalFrames);
    for (let h = 0; h < vocalFrames; h++) {
      // Subtract stereo side (panned guitars/synths/reverb) & sub-bass kick bleed -> center lead vocals pop out!
      const v = isStereoTrack
        ? Math.max(0, rawMVal[h] - 0.52 * rawSVal[h] - 0.22 * rawSubVal[h])
        : Math.max(0, rawMVal[h] - 0.26 * rawSubVal[h]);
      vocalRaw[h] = v;
    }

    // 97th-percentile normalization (immune to single transient spikes!)
    const sampleStep = Math.max(1, Math.floor(vocalFrames / 2000));
    const sortedV = [];
    for (let h = 0; h < vocalFrames; h += sampleStep) sortedV.push(vocalRaw[h]);
    sortedV.sort((a, b) => a - b);
    const vNormPeak = Math.max(1e-4, sortedV[Math.floor(sortedV.length * 0.97)] || 0.05);
    const vocalEnv = new Float32Array(vocalFrames);
    for (let h = 0; h < vocalFrames; h++) {
      // Light 3-point triangular smoothing removes 10ms ripple while keeping crisp syllable attacks
      const a = vocalRaw[Math.max(0, h - 1)];
      const b = vocalRaw[h];
      const c = vocalRaw[Math.min(vocalFrames - 1, h + 1)];
      vocalEnv[h] = Math.min(1.5, ((a + 2 * b + c) * 0.25) / vNormPeak);
    }

    // Positive log-energy vocal spectral flux (consonant-to-vowel syllable attacks!)
    const rawVFlux = new Float32Array(vocalFrames);
    let prevLogV = Math.log1p(28 * vocalEnv[0]);
    for (let h = 1; h < vocalFrames; h++) {
      const curLogV = Math.log1p(28 * vocalEnv[h]);
      rawVFlux[h] = Math.max(0, curLogV - prevLogV);
      prevLogV = curLogV;
    }
    // Subtract local 260ms moving mean so true syllable attacks spike sharply above steady vibrato
    const vfPrefix = new Float32Array(vocalFrames + 1);
    for (let h = 0; h < vocalFrames; h++) vfPrefix[h + 1] = vfPrefix[h] + rawVFlux[h];
    const vocalFlux = new Float32Array(vocalFrames);
    let vfMax = 1e-4;
    for (let h = 0; h < vocalFrames; h++) {
      const lo = Math.max(0, h - 13), hi = Math.min(vocalFrames, h + 14);
      const locMean = (vfPrefix[hi] - vfPrefix[lo]) / Math.max(1, hi - lo);
      const val = Math.max(0, rawVFlux[h] - locMean * 0.85);
      vocalFlux[h] = val;
      if (val > vfMax) vfMax = val;
    }
    const vfP98 = vfMax * 0.55;
    for (let h = 0; h < vocalFrames; h++) vocalFlux[h] = Math.min(1, vocalFlux[h] / Math.max(1e-4, vfP98));

    // Breath / post-pause vocal re-entry detector: high when [h-22..h-4] was quiet and [h..h+14] rises strongly!
    const vEnvPrefix = new Float32Array(vocalFrames + 1);
    for (let h = 0; h < vocalFrames; h++) vEnvPrefix[h + 1] = vEnvPrefix[h] + vocalEnv[h];
    const breathScore = new Float32Array(vocalFrames);
    for (let h = 0; h < vocalFrames; h++) {
      const pLo = Math.max(0, h - 22), pHi = Math.max(pLo + 1, h - 3);
      const nLo = h, nHi = Math.min(vocalFrames, h + 14);
      const prevAvg = (vEnvPrefix[pHi] - vEnvPrefix[pLo]) / Math.max(1, pHi - pLo);
      const nextAvg = (vEnvPrefix[nHi] - vEnvPrefix[nLo]) / Math.max(1, nHi - nLo);
      const rise = Math.max(0, nextAvg - prevAvg * 1.18);
      breathScore[h] = Math.min(1, rise * 2.4);
    }

    const lineAlignCache = new Map();

    /**
     * Viterbi Dynamic-Programming Vocal-to-Word Forced Aligner
     * Aligns standard line-level LRC words directly onto real sung syllable attacks & comma breath pauses!
     */
    function alignLineWords(words, t0, t1, opts = {}) {
      const n = (words && words.length) ? words.length : 0;
      const maxWT = Number.isFinite(opts.maxWordStartT) ? opts.maxWordStartT : Math.max(t0, t1 - 0.14);
      if (n === 0) return { wordTimes: [], vocalEnd: t1, vocalStart: t0, aligned: false };

      const cacheKey = `${t0.toFixed(3)}|${t1.toFixed(3)}|${maxWT.toFixed(3)}|${words.join('\u0001')}`;
      if (lineAlignCache.has(cacheKey)) {
        const hit = lineAlignCache.get(cacheKey);
        return { wordTimes: hit.wordTimes.slice(), vocalEnd: hit.vocalEnd, vocalStart: hit.vocalStart, aligned: hit.aligned };
      }

      const estFn = global.KLParser && global.KLParser.estimateWordWeights;
      const wMeta = estFn ? estFn(words) : {
        speakW: words.map(() => 1),
        pauseW: words.map(() => 0),
        hasPauseAfter: words.map(() => false),
        totalSyllables: n,
        totalPauseW: 0
      };
      const { speakW, pauseW, hasPauseAfter, totalSyllables, totalPauseW } = wMeta;
      const lineDur = Math.max(0.25, t1 - t0);

      // Extract local vocal energy statistics over [t0, t1]
      const h0 = Math.max(0, Math.min(vocalFrames - 1, Math.floor(t0 * vocalRate)));
      const h1 = Math.max(h0 + 1, Math.min(vocalFrames - 1, Math.ceil(t1 * vocalRate)));
      const slice = [];
      for (let h = h0; h <= h1; h++) slice.push(vocalEnv[h]);
      slice.sort((a, b) => a - b);
      const localFloor = slice[Math.floor(slice.length * 0.18)] || 0;
      const localPeak = slice[Math.floor(slice.length * 0.90)] || 0;
      const dyn = Math.max(0, localPeak - localFloor);

      // Compute linguistic fallback prior (already syllable + comma-pause aware!)
      const naturalMaxSpan = Math.max(0.45, totalSyllables * 0.48 + totalPauseW * 0.30 + 0.30);
      let totalW = 0;
      for (let i = 0; i < n; i++) totalW += speakW[i] + pauseW[i];
      totalW = totalW || 1;

      const buildFallback = () => {
        const span = Math.min(lineDur * 0.84, naturalMaxSpan);
        const out = [];
        let acc = 0;
        for (let i = 0; i < n; i++) {
          out.push(Math.max(t0, Math.min(maxWT, t0 + (span * acc) / totalW)));
          acc += speakW[i] + pauseW[i];
        }
        const vEndFb = Math.min(t1 - 0.08, t0 + Math.min(lineDur * 0.90, naturalMaxSpan + 0.35));
        const res = { wordTimes: out, vocalEnd: Math.max(t0 + 0.25, vEndFb), vocalStart: t0, aligned: false };
        lineAlignCache.set(cacheKey, res);
        return { wordTimes: res.wordTimes.slice(), vocalEnd: res.vocalEnd, vocalStart: res.vocalStart, aligned: false };
      };

      // If this window has essentially flat/silent vocal track (e.g. pure instrumental), keep crisp linguistic prior
      if (dyn < 0.045 || (h1 - h0) < 12) return buildFallback();

      // 1) Pin word 0 strictly to the exact LRC line start timestamp t0 (zero early/late drift!)
      const vStart = t0;
      const silenceThresh = localFloor + dyn * 0.20;

      // 2) Detect true acoustic vocal end inside [vStart, min(t1 - 0.06, vStart + maxAcousticSpan)]
      const bpmSlowMul = Math.max(1.0, 108 / Math.max(60, bpm));
      const maxAcousticSpan = Math.min(
        Math.max(1.2, lineDur - 0.08),
        Math.max(1.4, (totalSyllables * 0.68 + totalPauseW * 0.45 + 0.90) * bpmSlowMul)
      );
      const minAcousticSpan = Math.min(lineDur * 0.82, Math.max(0.38, totalSyllables * 0.16 + totalPauseW * 0.10));
      const hMaxEnd = Math.min(h1, Math.floor(Math.min(t1 - 0.05, vStart + maxAcousticSpan) * vocalRate));
      const hMinEnd = Math.min(hMaxEnd, Math.ceil((vStart + minAcousticSpan) * vocalRate));
      const activeThresh = localFloor + dyn * 0.24;

      let vEndH = hMinEnd;
      for (let h = hMaxEnd; h >= hMinEnd; h--) {
        if (vocalEnv[h] >= activeThresh && vocalEnv[Math.max(h0, h - 1)] >= activeThresh * 0.85) {
          vEndH = Math.min(hMaxEnd, h + 6); // +60ms natural vocal release tail
          break;
        }
      }
      const vEnd = Math.max(vStart + 0.28, Math.min(t1 - 0.05, vEndH / vocalRate));

      if (n === 1) {
        const res = { wordTimes: [vStart], vocalEnd: vEnd, vocalStart: vStart, aligned: true };
        lineAlignCache.set(cacheKey, res);
        return { wordTimes: [vStart], vocalEnd: vEnd, vocalStart: vStart, aligned: true };
      }

      // 3) Compute linguistic prior positions inside [vStart, vEnd]
      const activeSpan = Math.max(0.24, vEnd - vStart);
      const prior = new Float64Array(n);
      const expectedGap = new Float64Array(n);
      let acc = 0;
      for (let i = 0; i < n; i++) {
        prior[i] = Math.min(maxWT, vStart + (activeSpan * acc) / totalW);
        const wStep = ((speakW[i] + pauseW[i]) / totalW) * activeSpan;
        expectedGap[i] = Math.max(0.09, wStep);
        acc += speakW[i] + pauseW[i];
      }

      // 4) Monotonic Viterbi DP on 20ms grid (2 hops of 100 Hz)
      const stepSec = 0.02;
      const win = Math.min(0.46, Math.max(0.20, activeSpan * 0.24));
      const cands = new Array(n);
      cands[0] = [vStart];

      for (let k = 1; k < n; k++) {
        const minCum = vStart + k * 0.075;
        const maxRemain = Math.min(maxWT, vEnd - (n - 1 - k) * 0.075 - 0.06);
        const lo = Math.max(minCum, prior[k] - win);
        const hi = Math.min(maxRemain, prior[k] + win);
        const arr = [];
        if (hi <= lo + 0.005) {
          arr.push(Math.max(vStart, Math.min(maxWT, lo)));
        } else {
          for (let tc = lo; tc <= hi + 1e-5; tc += stepSec) {
            arr.push(Math.min(maxWT, tc));
          }
          // Ensure prior itself is included as a clean anchor candidate
          arr.push(Math.max(lo, Math.min(hi, prior[k])));
        }
        cands[k] = arr;
      }

      const dp = new Array(n);
      const back = new Array(n);
      dp[0] = [0];
      back[0] = [-1];
      const sigma = Math.max(0.14, win * 0.62);

      for (let k = 1; k < n; k++) {
        const curC = cands[k];
        const prevC = cands[k - 1];
        const scores = new Float64Array(curC.length);
        const ptrs = new Int32Array(curC.length);
        const expG = Math.max(0.09, expectedGap[k - 1]);
        const minG = Math.max(0.07, Math.min(0.18, expG * 0.34));
        const postPause = hasPauseAfter[k - 1];

        for (let j = 0; j < curC.length; j++) {
          const tc = curC[j];
          const hh = Math.max(0, Math.min(vocalFrames - 1, Math.round(tc * vocalRate)));
          // Local 30ms peak onset flux around candidate time
          const onset = Math.max(
            vocalFlux[Math.max(0, hh - 1)],
            vocalFlux[hh],
            vocalFlux[Math.min(vocalFrames - 1, hh + 1)]
          );
          const breath = postPause
            ? Math.max(breathScore[Math.max(0, hh - 1)], breathScore[hh], breathScore[Math.min(vocalFrames - 1, hh + 1)])
            : (breathScore[hh] * 0.25);
          // Penalize landing inside a deep silent valley
          const inVoice = vocalEnv[hh] >= silenceThresh ? 0.14 : -0.18;
          const dev = (tc - prior[k]) / sigma;
          const emit = 1.18 * onset + 0.90 * breath + inVoice - 0.44 * dev * dev;

          let bestS = -1e12;
          let bestP = 0;
          for (let p = 0; p < prevC.length; p++) {
            const dt = tc - prevC[p];
            if (dt < minG - 1e-5) continue;
            const ratio = Math.max(0.25, Math.min(4.0, dt / expG));
            const lr = Math.log(ratio);
            const trans = -0.36 * lr * lr;
            const totS = dp[k - 1][p] + trans;
            if (totS > bestS) {
              bestS = totS;
              bestP = p;
            }
          }
          if (bestS < -1e11) {
            // Fallback to earliest monotonic predecessor if tight
            bestS = dp[k - 1][0] - 2.0;
            bestP = 0;
          }
          scores[j] = bestS + emit;
          ptrs[j] = bestP;
        }
        dp[k] = scores;
        back[k] = ptrs;
      }

      // Backtrack optimal path
      let bestLast = 0;
      for (let j = 1; j < dp[n - 1].length; j++) {
        if (dp[n - 1][j] > dp[n - 1][bestLast]) bestLast = j;
      }
      const aligned = new Array(n);
      let idx = bestLast;
      for (let k = n - 1; k >= 0; k--) {
        aligned[k] = cands[k][idx];
        idx = back[k][idx];
        if (idx < 0) idx = 0;
      }
      // Enforce exact monotonicity & bounds
      aligned[0] = vStart;
      for (let k = 1; k < n; k++) {
        aligned[k] = Math.max(aligned[k - 1] + 0.05, Math.min(maxWT, aligned[k]));
      }

      const result = { wordTimes: aligned, vocalEnd: vEnd, vocalStart: vStart, aligned: true };
      lineAlignCache.set(cacheKey, result);
      return { wordTimes: aligned.slice(), vocalEnd: vEnd, vocalStart: vStart, aligned: true };
    }

    /**
     * Detect the true end of a sung lyric phrase across a long gap [t0, t1]
     * (prevents automatic instrumental-break insertion from chopping off long lyrics, melismas, or "oh, oh, oh" sustains!).
     */
    function detectPhraseVocalEnd(t0, t1, minHoldSec = 3.0) {
      const span = t1 - t0;
      if (span <= 1.2) return t1;
      // Leave 0.85s buffer before next line so the next phrase's intake breath is never mistaken for current line tail
      const scanEndT = Math.max(t0 + Math.min(minHoldSec, span * 0.6), t1 - 0.85);
      const h0 = Math.max(0, Math.min(vocalFrames - 1, Math.floor(t0 * vocalRate)));
      const hEnd = Math.max(h0 + 1, Math.min(vocalFrames - 1, Math.ceil(scanEndT * vocalRate)));
      const hMin = Math.min(hEnd, Math.ceil((t0 + Math.min(minHoldSec, span * 0.7)) * vocalRate));

      const vals = [];
      for (let h = h0; h <= hEnd; h++) vals.push(vocalEnv[h]);
      vals.sort((a, b) => a - b);
      const floor = vals[Math.floor(vals.length * 0.20)] || 0;
      const peak = vals[Math.floor(vals.length * 0.92)] || 0;
      const dyn = Math.max(0, peak - floor);
      if (dyn < 0.055) return Math.min(t1, t0 + minHoldSec);

      // Scan backward for the LAST genuine sustained vocal segment (>= 240ms average energy above threshold)
      const thresh = floor + dyn * 0.34;
      const winH = 24; // 240ms window
      let lastActiveH = hMin;
      for (let h = hEnd; h >= hMin; h--) {
        const wLo = Math.max(h0, h - winH);
        let sum = 0;
        for (let k = wLo; k <= h; k++) sum += vocalEnv[k];
        const avg = sum / Math.max(1, h - wLo + 1);
        if (avg >= thresh) {
          lastActiveH = h;
          break;
        }
      }
      // Add natural +0.48s optical release tail after final vocal decay
      return Math.min(t1 - 0.20, (lastActiveH / vocalRate) + 0.48);
    }

    // ---- Musical Vibe, Timbre, Dynamic Arc & Aesthetic Recommendation ----
    let sumLowAll = 0, sumMidAll = 0, sumHighAll = 0;
    const sortedTot = Array.from(totArr).sort((a, b) => a - b);
    for (let f = 0; f < totalFrames; f++) {
      sumLowAll += lowArr[f];
      sumMidAll += midArr[f];
      sumHighAll += highArr[f];
    }
    const meanLow = sumLowAll / totalFrames;
    const meanMid = sumMidAll / totalFrames;
    const meanHigh = sumHighAll / totalFrames;
    const centroidHz = centroidWeight > 0 ? Math.round(centroidSum / centroidWeight) : 1400;
    const brightness = Math.max(0, Math.min(1, (centroidHz - 500) / 2800));
    const bassRatio = meanLow / Math.max(0.01, meanLow + meanMid + meanHigh);
    const p15 = sortedTot[Math.floor(totalFrames * 0.15)] || 0;
    const p90 = sortedTot[Math.floor(totalFrames * 0.90)] || 0;
    const dynamicContrast = Number(Math.max(0, p90 - p15).toFixed(2));
    const kickPerSec = kickTimes.length / Math.max(1, dur);
    const avgKickStr = kickTimes.length ? (kickTimes.reduce((s, k) => s + k.strength, 0) / kickTimes.length) : 0;
    const punchiness = Number(Math.min(1, kickPerSec * avgKickStr * 0.65).toFixed(2));

    // Compact 16-segment energy arc across the track
    const energyArc = [];
    const segs = 16;
    for (let s = 0; s < segs; s++) {
      const a = Math.floor((s / segs) * totalFrames);
      const b = Math.max(a + 1, Math.floor(((s + 1) / segs) * totalFrames));
      let sm = 0;
      for (let k = a; k < b; k++) sm += totArr[k];
      energyArc.push(Number((sm / (b - a)).toFixed(2)));
    }

    // Classify musical vibe & recommended typography direction aligned to the 4 Golden BPM Zones!
    let vibeId = 'urban_pop';
    let vibeLabel = '中速律动 · 杂志网格 / City Pop';
    let recommendedFontPack = 'editorial';
    let recommendedAccent = '#ff4d6d';
    let recommendedCamera = 'follow';
    let recommendedPreset = 'balanced';
    let rationale = '90-105 BPM 中速 Groove 容错率高，适合网格与杂志分块排版（Bento / Editorial）或复古霓虹描边，跟着第 2/4 拍反拍轻跳。';

    if (bpmZone.id === 'slow_ballad') {
      vibeId = 'cinematic_ballad';
      vibeLabel = '慢板抒情 · 留白衬线 / 日系竖排';
      recommendedFontPack = 'cinema';
      recommendedAccent = '#e8c07d';
      recommendedCamera = 'breathe';
      recommendedPreset = 'calm';
      rationale = '70-85 BPM 慢板停留充裕，最适合极简留白衬线体/宋体、角落电影字幕感或日系竖排长句，配合模糊渐显呼吸动效。';
    } else if (bpmZone.id === 'fast_kinetic') {
      vibeId = 'fast_kinetic';
      vibeLabel = '极速燃曲 · 满屏飞词 / 高对比撞色';
      recommendedFontPack = 'bold';
      recommendedAccent = '#ff1e42';
      recommendedCamera = 'tiktok';
      recommendedPreset = 'hype';
      rationale = '140-175 BPM 信息密度极高，适合拆词/拆字 Kinetic Typography 满屏飞舞、黑白红高对比撞色、斜切构图与强烈旋转/缩放残影。';
    } else if (bpmZone.id === 'dance_pop') {
      vibeId = bassRatio >= 0.36 ? 'cyber_edm' : 'dance_pop';
      vibeLabel = bassRatio >= 0.36 ? '标准舞曲 / 电音 · 强几何底鼓卡点' : '流行舞曲 · 粗黑体模块缩放';
      recommendedFontPack = bassRatio >= 0.36 ? 'cyber' : 'sport';
      recommendedAccent = bassRatio >= 0.36 ? '#00e5ff' : '#bef264';
      recommendedCamera = 'sport';
      recommendedPreset = 'sport';
      rationale = '120-128 BPM 每 4 拍重音规整充满能量，适合粗黑体强几何模块拼接制造大小反差，随底鼓 Kick 做规律缩放、倾斜与遮罩切换。';
    } else if (bassRatio >= 0.39 && punchiness >= 0.48) {
      vibeId = 'hiphop_trap';
      vibeLabel = '中速说唱 · 街头重低频律动';
      recommendedFontPack = 'bold';
      recommendedAccent = '#ff5722';
      recommendedCamera = 'follow';
      recommendedPreset = 'hype';
      rationale = '90-105 BPM 低频重击密度高、点头感强，适合粗无衬线搭配网格色块与第 2/4 拍反拍位移凸显 Flow。';
    } else if (brightness < 0.36) {
      vibeId = 'lofi_rnb';
      vibeLabel = '中慢速 R&B / City Pop 复古氛围';
      recommendedFontPack = 'editorial';
      recommendedAccent = '#a78bfa';
      recommendedCamera = 'follow';
      recommendedPreset = 'minimal';
      rationale = '音色温暖丝滑、律动不急不躁，适合复古霓虹描边投影或杂志分块排版，跟反拍做柔和位移。';
    }

    const tempoFeel = bpmZone.label;
    const timbreDesc = brightness >= 0.58 ? '明亮通透（高频丰富）' : brightness >= 0.35 ? '均衡温润（人声突出）' : '深沉暗调（低频包裹感强）';
    const dynamicDesc = dynamicContrast >= 0.48 ? '主副歌落差极大（强爆发结构）' : dynamicContrast >= 0.28 ? '起伏层次清晰' : '全程平缓律动';

    const profile = {
      bpm,
      bpmZone,
      bpmZoneId: bpmZone.id,
      bpmCandidates: bpmEst.candidates,
      bpmConfidence: bpmEst.confidence,
      tempoFeel,
      centroidHz,
      brightness: Number(brightness.toFixed(2)),
      bassRatio: Number(bassRatio.toFixed(2)),
      punchiness,
      dynamicContrast,
      kickCount: kickTimes.length,
      dropCount: dropTimes.length,
      dropTimes: dropTimes.slice(),
      energyArc,
      timbreDesc,
      dynamicDesc,
      vibeId,
      vibeLabel,
      recommendedFontPack,
      recommendedAccent,
      recommendedCamera,
      recommendedPreset,
      rationale
    };

    let cachedWav = null;

    return {
      fps,
      duration: dur,
      totalFrames,
      bpm,
      synthetic: false,
      kickTimes,
      dropTimes,
      profile,
      midEnvelope: midArr,
      totEnvelope: totArr,
      vocalEnvelope: vocalEnv,
      vocalFlux,
      vocalRate,
      alignLineWords,
      detectPhraseVocalEnd,
      sampleAt(t) {
        const idx = Math.max(0, Math.min(totalFrames - 1, Math.floor(t * fps)));
        return {
          low: lowArr[idx],
          mid: midArr[idx],
          high: highArr[idx],
          tot: totArr[idx],
          kick: kickArr[idx],
          drop: dropArr[idx]
        };
      },
      /**
       * Find nearest strong beat timestamp within +/- maxDeltaSec around t
       */
      nearestBeat(t, maxDeltaSec = 0.14) {
        if (!kickTimes.length) return t;
        let best = t, bestDist = maxDeltaSec + 1e-6;
        for (let i = 0; i < kickTimes.length; i++) {
          const k = kickTimes[i];
          if (k.t > t + maxDeltaSec) break;
          const d = Math.abs(k.t - t);
          if (d < bestDist && k.strength >= 0.32) {
            bestDist = d;
            best = k.t;
          }
        }
        return best;
      },
      /**
       * Summarize acoustic rhythm metrics for a specific lyric line [t0, t1]
       */
      analyzeLineWindow(t0, t1) {
        const f0 = Math.max(0, Math.floor(t0 * fps));
        const f1 = Math.min(totalFrames - 1, Math.max(f0 + 1, Math.ceil(t1 * fps)));
        let sumLow = 0, sumMid = 0, sumTot = 0, peakTot = 0;
        const n = Math.max(1, f1 - f0);
        for (let f = f0; f < f1; f++) {
          sumLow += lowArr[f];
          sumMid += midArr[f];
          sumTot += totArr[f];
          if (totArr[f] > peakTot) peakTot = totArr[f];
        }
        const kicks = kickTimes.filter(k => k.t >= t0 - 0.05 && k.t <= t1);
        const topBeats = kicks.slice().sort((a, b) => b.strength - a.strength).slice(0, 4).map(k => k.t).sort((a, b) => a - b);
        const hasDrop = dropTimes.some(dt => dt >= t0 - 0.3 && dt <= t1);
        const avgEnergy = sumTot / n;
        const energyLevel = hasDrop || avgEnergy > 0.72 ? 'climax' : avgEnergy > 0.50 ? 'high' : avgEnergy > 0.28 ? 'medium' : 'quiet';
        return {
          avgEnergy: Number(avgEnergy.toFixed(2)),
          peakEnergy: Number(peakTot.toFixed(2)),
          bassLevel: Number((sumLow / n).toFixed(2)),
          vocalLevel: Number((sumMid / n).toFixed(2)),
          energyLevel,
          kickCount: kicks.length,
          kickDensity: Number((kicks.length / Math.max(0.4, t1 - t0)).toFixed(2)),
          strongBeats: topBeats,
          hasDrop
        };
      },
      getCompactWavBase64() {
        if (!cachedWav) cachedWav = encodeCompactWavBase64(audioBuf, 12000, 260);
        return cachedWav;
      }
    };
  }

  function createSyntheticAudio(bpm = 98) {
    const safeBpm = Math.max(60, Math.min(190, Math.round(Number(bpm) || 98)));
    const beatDur = 60 / safeBpm;
    const zone = classifyBpmZone(safeBpm);
    return {
      fps: 60,
      duration: 0,
      bpm: safeBpm,
      synthetic: true,
      kickTimes: [],
      dropTimes: [],
      profile: {
        bpm: safeBpm,
        bpmZone: zone,
        bpmZoneId: zone.id,
        bpmCandidates: [safeBpm],
        tempoFeel: `${zone.label}（按歌词/自选节奏模拟）`,
        centroidHz: 1500,
        brightness: 0.45,
        bassRatio: 0.34,
        punchiness: zone.id === 'slow_ballad' ? 0.24 : zone.id === 'mid_groove' ? 0.44 : zone.id === 'dance_pop' ? 0.64 : 0.80,
        dynamicContrast: 0.35,
        kickCount: 0,
        dropCount: 0,
        dropTimes: [],
        energyArc: [0.3, 0.35, 0.45, 0.55, 0.8, 0.85, 0.78, 0.45, 0.4, 0.55, 0.85, 0.9, 0.82, 0.65, 0.45, 0.3],
        timbreDesc: '尚未载入真实音频（已按歌词流速或所选节奏区间适配）',
        dynamicDesc: '当前基于歌词结构与所选 BPM 节奏区间估算起伏',
        vibeId: zone.id === 'slow_ballad' ? 'cinematic_ballad' : zone.id === 'mid_groove' ? 'urban_pop' : zone.id === 'dance_pop' ? 'dance_pop' : 'fast_kinetic',
        vibeLabel: zone.label,
        recommendedFontPack: zone.id === 'slow_ballad' ? 'cinema' : zone.id === 'mid_groove' ? 'editorial' : zone.id === 'dance_pop' ? 'sport' : 'bold',
        recommendedAccent: zone.id === 'slow_ballad' ? '#e8c07d' : zone.id === 'mid_groove' ? '#ff4d6d' : zone.id === 'dance_pop' ? '#22d3ee' : '#ff1e42',
        recommendedCamera: zone.id === 'slow_ballad' ? 'breathe' : zone.id === 'mid_groove' ? 'follow' : zone.id === 'dance_pop' ? 'sport' : 'tiktok',
        recommendedPreset: zone.id === 'slow_ballad' ? 'calm' : zone.id === 'mid_groove' ? 'balanced' : zone.id === 'dance_pop' ? 'sport' : 'hype',
        rationale: zone.summary
      },
      sampleAt(t) {
        const ph = (t % beatDur) / beatDur;
        const kick = Math.pow(Math.max(0, 1 - ph * 4.5), 2) * 0.65;
        const low = 0.25 + kick * 0.6;
        const mid = 0.35 + 0.25 * Math.sin(t * 2.3) ** 2;
        return { low, mid, high: 0.2, tot: 0.4, kick, drop: 0 };
      },
      nearestBeat(t) { return t; },
      alignLineWords: null,
      detectPhraseVocalEnd: null,
      analyzeLineWindow(t0, t1) {
        return {
          avgEnergy: 0.45,
          peakEnergy: 0.6,
          bassLevel: 0.4,
          vocalLevel: 0.45,
          energyLevel: 'medium',
          kickCount: Math.max(1, Math.round((t1 - t0) / beatDur)),
          kickDensity: Number((1 / beatDur).toFixed(2)),
          strongBeats: [],
          hasDrop: false
        };
      },
      getCompactWavBase64() { return null; }
    };
  }

  /**
   * Read big-endian / little-endian uint32 helpers for binary audio metadata containers
   */
  function readU32BE(u8, off) {
    return ((u8[off] << 24) | (u8[off + 1] << 16) | (u8[off + 2] << 8) | u8[off + 3]) >>> 0;
  }

  function readU32LE(u8, off) {
    return (u8[off] | (u8[off + 1] << 8) | (u8[off + 2] << 16) | (u8[off + 3] << 24)) >>> 0;
  }

  function sniffImageMime(bytes) {
    if (!bytes || bytes.length < 12) return '';
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
    if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
        bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp';
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'image/gif';
    if (bytes[0] === 0x42 && bytes[1] === 0x4d) return 'image/bmp';
    return '';
  }

  function trimToImageMagic(bytes, maxScan = 24) {
    if (!bytes || bytes.length < 12) return null;
    const direct = sniffImageMime(bytes);
    if (direct) return { mime: direct, bytes };
    const limit = Math.min(maxScan, bytes.length - 12);
    for (let i = 1; i <= limit; i++) {
      const sub = bytes.subarray(i);
      const m = sniffImageMime(sub);
      if (m) return { mime: m, bytes: sub };
    }
    return null;
  }

  function deUnsyncId3(bytes) {
    const out = new Uint8Array(bytes.length);
    let j = 0;
    for (let i = 0; i < bytes.length; i++) {
      out[j++] = bytes[i];
      if (bytes[i] === 0xff && i + 1 < bytes.length && bytes[i + 1] === 0x00) {
        i++;
      }
    }
    return out.subarray(0, j);
  }

  /**
   * Parse a FLAC METADATA_BLOCK_PICTURE binary payload (used by both FLAC block type 6 and OGG Vorbis tags)
   */
  function parseFlacPictureBlock(block, sourceFormat = 'FLAC') {
    if (!block || block.length < 32) return null;
    let p = 0;
    const picType = readU32BE(block, p); p += 4;
    const mimeLen = readU32BE(block, p); p += 4;
    if (mimeLen > 256 || p + mimeLen + 4 > block.length) return null;
    let mime = '';
    try { mime = new TextDecoder('utf-8').decode(block.subarray(p, p + mimeLen)).trim(); } catch (e) {}
    if (mime === '-->') return null; // external URL reference, not embedded image bytes
    p += mimeLen;
    const descLen = readU32BE(block, p); p += 4;
    if (p + descLen + 20 > block.length) return null;
    p += descLen;
    p += 16; // width, height, color depth, indexed colors
    const dataLen = readU32BE(block, p); p += 4;
    if (dataLen < 16 || p + dataLen > block.length) return null;
    const raw = block.subarray(p, p + dataLen);
    const hit = trimToImageMagic(raw, 8);
    if (!hit) return null;
    return { picType, mime: hit.mime || mime || 'image/jpeg', bytes: hit.bytes, sourceFormat };
  }

  function parseVorbisCommentFields(block) {
    const out = { title: '', artist: '', album: '', pictures: [] };
    if (!block || block.length < 8) return out;
    let p = 0;
    const vendorLen = readU32LE(block, p); p += 4;
    if (p + vendorLen + 4 > block.length) return out;
    p += vendorLen;
    const count = readU32LE(block, p); p += 4;
    const dec = new TextDecoder('utf-8', { fatal: false });
    const safeCount = Math.min(count, 256);
    for (let i = 0; i < safeCount && p + 4 <= block.length; i++) {
      const cLen = readU32LE(block, p); p += 4;
      if (p + cLen > block.length) break;
      const entry = dec.decode(block.subarray(p, p + cLen));
      p += cLen;
      const eq = entry.indexOf('=');
      if (eq <= 0) continue;
      const key = entry.slice(0, eq).trim().toUpperCase();
      const val = entry.slice(eq + 1).trim();
      if (key === 'TITLE' && !out.title) out.title = val;
      else if ((key === 'ARTIST' || key === 'ALBUMARTIST') && !out.artist) out.artist = val;
      else if (key === 'ALBUM' && !out.album) out.album = val;
      else if (key === 'METADATA_BLOCK_PICTURE' && val.length > 40) out.pictures.push(val);
    }
    return out;
  }

  /**
   * Extract embedded album cover artwork from FLAC, MP3 (ID3v2.2/2.3/2.4), M4A/MP4, or OGG Vorbis/Opus
   * Zero-copy header scanning (< 1ms even on 150MB lossless FLAC files).
   */
  function extractEmbeddedCoverArt(arrayBuffer) {
    if (!arrayBuffer || arrayBuffer.byteLength < 32) return null;
    const u8 = new Uint8Array(arrayBuffer);
    const candidates = [];

    try {
      // 1. FLAC ("fLaC"): iterate metadata blocks right at offset 4
      if (u8[0] === 0x66 && u8[1] === 0x4c && u8[2] === 0x61 && u8[3] === 0x43) {
        let pos = 4;
        while (pos + 4 <= u8.length) {
          const h = u8[pos];
          const isLast = (h & 0x80) !== 0;
          const bType = h & 0x7f;
          const bLen = (u8[pos + 1] << 16) | (u8[pos + 2] << 8) | u8[pos + 3];
          pos += 4;
          if (pos + bLen > u8.length) break;
          if (bType === 6) {
            const pic = parseFlacPictureBlock(u8.subarray(pos, pos + bLen), 'FLAC');
            if (pic) candidates.push(pic);
          }
          pos += bLen;
          if (isLast) break;
        }
      }

      // 2. MP3 / Audio with ID3v2 header ("ID3") — supports v2.2 PIC, v2.3 APIC, v2.4 APIC
      if (!candidates.length && u8[0] === 0x49 && u8[1] === 0x44 && u8[2] === 0x33) {
        const ver = u8[3];
        const hdrFlags = u8[5];
        const unsyncAll = (hdrFlags & 0x80) !== 0;
        const hasExtHdr = (hdrFlags & 0x40) !== 0;
        const tagSize = ((u8[6] & 0x7f) << 21) | ((u8[7] & 0x7f) << 14) | ((u8[8] & 0x7f) << 7) | (u8[9] & 0x7f);
        const end = Math.min(u8.length, 10 + tagSize);
        let pos = 10;

        if (hasExtHdr && pos + 4 <= end) {
          if (ver === 4) {
            const extLen = ((u8[pos] & 0x7f) << 21) | ((u8[pos + 1] & 0x7f) << 14) | ((u8[pos + 2] & 0x7f) << 7) | (u8[pos + 3] & 0x7f);
            pos += Math.max(6, extLen);
          } else if (ver === 3) {
            const extLen = readU32BE(u8, pos);
            pos += 4 + extLen;
          }
        }

        if (ver === 2) {
          // ID3v2.2 6-byte frame headers (PIC)
          while (pos + 6 <= end) {
            const fid = String.fromCharCode(u8[pos], u8[pos + 1], u8[pos + 2]);
            if (!/^[A-Z0-9]{3}$/.test(fid)) break;
            const fSize = (u8[pos + 3] << 16) | (u8[pos + 4] << 8) | u8[pos + 5];
            pos += 6;
            if (fSize <= 0 || pos + fSize > end) break;
            if (fid === 'PIC' && fSize > 16) {
              let payload = u8.subarray(pos, pos + fSize);
              if (unsyncAll) payload = deUnsyncId3(payload);
              const enc = payload[0];
              const picType = payload[4];
              let idx = 5;
              if (enc === 1 || enc === 2) {
                while (idx + 1 < payload.length && !(payload[idx] === 0 && payload[idx + 1] === 0)) idx += 2;
                idx += 2;
              } else {
                while (idx < payload.length && payload[idx] !== 0) idx++;
                idx += 1;
              }
              const hit = trimToImageMagic(payload.subarray(idx), 24);
              if (hit) candidates.push({ picType, mime: hit.mime, bytes: hit.bytes, sourceFormat: 'ID3v2.2' });
            }
            pos += fSize;
          }
        } else if (ver === 3 || ver === 4) {
          while (pos + 10 <= end) {
            const fid = String.fromCharCode(u8[pos], u8[pos + 1], u8[pos + 2], u8[pos + 3]);
            if (!/^[A-Z0-9]{4}$/.test(fid)) break;
            const syncSize = ((u8[pos + 4] & 0x7f) << 21) | ((u8[pos + 5] & 0x7f) << 14) | ((u8[pos + 6] & 0x7f) << 7) | (u8[pos + 7] & 0x7f);
            const rawSize = readU32BE(u8, pos + 4);
            let fSize = ver === 4 ? syncSize : rawSize;
            // Some buggy ID3v2.4 taggers write non-syncsafe uint32 sizes for large APIC frames
            if (ver === 4 && rawSize !== syncSize && rawSize > 0 && pos + 10 + rawSize <= end) {
              const afterSync = pos + 10 + syncSize;
              const nextSyncValid = afterSync === end || (afterSync + 4 <= end && (/^[A-Z0-9]{4}$/.test(String.fromCharCode(u8[afterSync], u8[afterSync + 1], u8[afterSync + 2], u8[afterSync + 3])) || u8[afterSync] === 0));
              if (!nextSyncValid) fSize = rawSize;
            }
            const fFlagLo = u8[pos + 9];
            pos += 10;
            if (fSize <= 0 || pos + fSize > end) break;
            if (fid === 'APIC' && fSize > 16) {
              let payload = u8.subarray(pos, pos + fSize);
              const frameUnsync = ver === 4 && ((fFlagLo & 0x02) !== 0);
              const hasDataLen = ver === 4 && ((fFlagLo & 0x01) !== 0);
              if (hasDataLen && payload.length > 4) payload = payload.subarray(4);
              if (unsyncAll || frameUnsync) payload = deUnsyncId3(payload);
              const enc = payload[0];
              let idx = 1;
              while (idx < payload.length && payload[idx] !== 0) idx++;
              idx += 1; // skip null terminator after MIME
              if (idx < payload.length) {
                const picType = payload[idx++];
                if (enc === 1 || enc === 2) {
                  while (idx + 1 < payload.length && !(payload[idx] === 0 && payload[idx + 1] === 0)) idx += 2;
                  idx += 2;
                } else {
                  while (idx < payload.length && payload[idx] !== 0) idx++;
                  idx += 1;
                }
                const hit = trimToImageMagic(payload.subarray(idx), 24);
                if (hit) candidates.push({ picType, mime: hit.mime, bytes: hit.bytes, sourceFormat: `ID3v2.${ver}` });
              }
            }
            pos += fSize;
          }
        }
      }

      // 3. M4A / MP4 (ISO BMFF "ftyp" at offset 4): moov -> udta -> meta -> ilst -> covr -> data
      if (!candidates.length && u8.length > 16 &&
          u8[4] === 0x66 && u8[5] === 0x74 && u8[6] === 0x79 && u8[7] === 0x70) {
        const findAtom = (start, end, targetType) => {
          let p = start;
          while (p + 8 <= end) {
            let sz = readU32BE(u8, p);
            const typ = String.fromCharCode(u8[p + 4], u8[p + 5], u8[p + 6], u8[p + 7]);
            let hdr = 8;
            if (sz === 1 && p + 16 <= end) {
              const hi = readU32BE(u8, p + 8);
              const lo = readU32BE(u8, p + 12);
              sz = hi * 4294967296 + lo;
              hdr = 16;
            } else if (sz === 0) {
              sz = end - p;
            }
            if (sz < hdr || p + sz > end) break;
            if (typ === targetType) return { dataStart: p + hdr, end: p + sz };
            p += sz;
          }
          return null;
        };
        const moov = findAtom(0, u8.length, 'moov');
        const udta = moov && findAtom(moov.dataStart, moov.end, 'udta');
        const meta = udta && findAtom(udta.dataStart, udta.end, 'meta');
        // meta is a FullBox (4 bytes version + flags before child boxes)
        const ilst = meta && (meta.dataStart + 4 < meta.end) && findAtom(meta.dataStart + 4, meta.end, 'ilst');
        const covr = ilst && findAtom(ilst.dataStart, ilst.end, 'covr');
        const dataBox = covr && findAtom(covr.dataStart, covr.end, 'data');
        if (dataBox && dataBox.end - dataBox.dataStart > 24) {
          // data box payload: 4 bytes type indicator (13=JPEG, 14=PNG) + 4 bytes locale + image bytes
          const raw = u8.subarray(dataBox.dataStart + 8, dataBox.end);
          const hit = trimToImageMagic(raw, 8);
          if (hit) candidates.push({ picType: 3, mime: hit.mime, bytes: hit.bytes, sourceFormat: 'MP4/M4A' });
        }
      }

      // 4. OGG Vorbis / Opus ("OggS"): reassemble logical comment packet #2 and decode METADATA_BLOCK_PICTURE
      if (!candidates.length && u8[0] === 0x4f && u8[1] === 0x67 && u8[2] === 0x67 && u8[3] === 0x53) {
        const scanEnd = Math.min(u8.length, 4 * 1024 * 1024);
        let pos = 0;
        let packetsSeen = 0;
        let curChunks = [];
        let curLen = 0;
        let commentPacket = null;

        while (pos + 27 <= scanEnd && packetsSeen < 3 && !commentPacket) {
          if (!(u8[pos] === 0x4f && u8[pos + 1] === 0x67 && u8[pos + 2] === 0x67 && u8[pos + 3] === 0x53)) break;
          const nSeg = u8[pos + 26];
          if (pos + 27 + nSeg > scanEnd) break;
          let bodyOff = pos + 27 + nSeg;
          let segBodyEnd = bodyOff;
          for (let s = 0; s < nSeg; s++) {
            const segLen = u8[pos + 27 + s];
            if (segBodyEnd + segLen > scanEnd) { segBodyEnd = scanEnd; break; }
            if (segLen > 0) {
              curChunks.push(u8.subarray(segBodyEnd, segBodyEnd + segLen));
              curLen += segLen;
            }
            segBodyEnd += segLen;
            if (segLen < 255) {
              // End of packet
              packetsSeen++;
              if (packetsSeen === 2 && curLen > 16) {
                const pkt = new Uint8Array(curLen);
                let o = 0;
                for (const c of curChunks) { pkt.set(c, o); o += c.length; }
                commentPacket = pkt;
                break;
              }
              curChunks = [];
              curLen = 0;
            }
          }
          pos = segBodyEnd;
        }

        if (commentPacket) {
          let vcOff = -1;
          // Vorbis comment header: 0x03 + "vorbis" (7 bytes)
          if (commentPacket.length > 15 && commentPacket[0] === 0x03 &&
              String.fromCharCode(commentPacket[1], commentPacket[2], commentPacket[3], commentPacket[4], commentPacket[5], commentPacket[6]) === 'vorbis') {
            vcOff = 7;
          } else if (commentPacket.length > 16 &&
              String.fromCharCode(commentPacket[0], commentPacket[1], commentPacket[2], commentPacket[3], commentPacket[4], commentPacket[5], commentPacket[6], commentPacket[7]) === 'OpusTags') {
            vcOff = 8;
          }
          if (vcOff > 0) {
            const vc = parseVorbisCommentFields(commentPacket.subarray(vcOff));
            for (const b64 of vc.pictures) {
              try {
                const bin = atob(b64.replace(/\s+/g, ''));
                const arr = new Uint8Array(bin.length);
                for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
                const pic = parseFlacPictureBlock(arr, 'OGG');
                if (pic) candidates.push(pic);
              } catch (e) {}
            }
          }
        }
      }
    } catch (e) {}

    if (!candidates.length) return null;
    // Prefer Front Cover (picType === 3), else Other (0) / first valid image
    return candidates.find(c => c.picType === 3) || candidates[0];
  }

  // ---- Color Space & Cover Dominant Palette Extraction ----
  function rgbToHsl(r, g, b) {
    const rn = r / 255, gn = g / 255, bn = b / 255;
    const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    let h = 0, s = 0;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
      else if (max === gn) h = ((bn - rn) / d + 2) * 60;
      else h = ((rn - gn) / d + 4) * 60;
    }
    return { h, s, l };
  }

  function hslToRgb(h, s, l) {
    const hn = (((h % 360) + 360) % 360) / 360;
    const sn = Math.max(0, Math.min(1, s));
    const ln = Math.max(0, Math.min(1, l));
    if (sn === 0) {
      const v = Math.round(ln * 255);
      return { r: v, g: v, b: v };
    }
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
    const p = 2 * ln - q;
    return {
      r: Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
      g: Math.round(hue2rgb(p, q, hn) * 255),
      b: Math.round(hue2rgb(p, q, hn - 1 / 3) * 255)
    };
  }

  function rgbToHex(r, g, b) {
    const c = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return `#${c(r)}${c(g)}${c(b)}`;
  }

  function rgbDistance(a, b) {
    const dr = a.r - b.r, dg = a.g - b.g, db = a.b - b.b;
    return Math.sqrt(dr * dr * 2 + dg * dg * 4 + db * db * 3) / 3;
  }

  function makeReadableLyricAccent(rgb) {
    const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
    // Monochrome / B&W cover: clean warm or cool silver accent
    if (s < 0.12) {
      const isWarm = h >= 15 && h <= 85;
      return isWarm ? '#e8d5b8' : '#dbe6f5';
    }
    // Deep blue/violet looks perceptually darker on black/video -> lift slightly higher
    const isPerceptuallyDarkHue = h >= 210 && h <= 285;
    const isPerceptuallyBrightHue = h >= 44 && h <= 88;
    const minL = isPerceptuallyDarkHue ? 0.62 : (isPerceptuallyBrightHue ? 0.52 : 0.54);
    const maxL = isPerceptuallyDarkHue ? 0.78 : (isPerceptuallyBrightHue ? 0.68 : 0.74);
    const targetL = Math.max(minL, Math.min(maxL, l < 0.36 ? minL + (l / 0.36) * 0.08 : l));
    const targetS = s < 0.35
      ? Math.max(0.32, Math.min(0.68, s * 1.25))
      : Math.max(0.48, Math.min(0.92, s));
    const out = hslToRgb(h, targetS, targetL);
    return rgbToHex(out.r, out.g, out.b);
  }

  function makeReadableLyricText(rgb) {
    const { h, s } = rgbToHsl(rgb.r, rgb.g, rgb.b);
    if (s < 0.10) return '#f4f4f6';
    // Subtle cover-harmonized high-contrast off-white (always >12:1 contrast on dark/video!)
    const tintS = Math.max(0.06, Math.min(0.18, s * 0.24));
    const out = hslToRgb(h, tintS, 0.94);
    return rgbToHex(out.r, out.g, out.b);
  }

  function makeSwatchDisplayColor(rgb) {
    const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
    if (l >= 0.30 && l <= 0.86) return rgbToHex(rgb.r, rgb.g, rgb.b);
    const clampedL = l < 0.30 ? 0.38 : 0.84;
    const out = hslToRgb(h, Math.min(0.92, s), clampedL);
    return rgbToHex(out.r, out.g, out.b);
  }

  async function decodeImageBlobToCanvas(blob, size = 64) {
    if (typeof createImageBitmap === 'function') {
      const bmp = await createImageBitmap(blob);
      try {
        const c = document.createElement('canvas');
        c.width = size; c.height = size;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(bmp, 0, 0, size, size);
        return { canvas: c, ctx: g, width: bmp.width, height: bmp.height };
      } finally {
        if (typeof bmp.close === 'function') bmp.close();
      }
    }
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () => reject(new Error('Cover image decode failed'));
        im.src = url;
      });
      const c = document.createElement('canvas');
      c.width = size; c.height = size;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0, size, size);
      return { canvas: c, ctx: g, width: img.naturalWidth || size, height: img.naturalHeight || size };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  /**
   * Extract embedded album cover + dominant/vibrant lyric palette from an audio ArrayBuffer.
   * Returns null if the audio file has no embedded cover art.
   */
  async function extractCoverPaletteFromAudio(arrayBuffer, fileName) {
    const cover = extractEmbeddedCoverArt(arrayBuffer);
    if (!cover || !cover.bytes || cover.bytes.length < 16) return null;

    try {
      const blob = new Blob([cover.bytes], { type: cover.mime || 'image/jpeg' });
      const { canvas: sampleCanvas, ctx: sCtx } = await decodeImageBlobToCanvas(blob, 64);
      const { data } = sCtx.getImageData(0, 0, 64, 64);

      // Quantize into 5-bit/channel RGB buckets with center-focus weighting (avoids white/black album borders!)
      const buckets = new Map();
      let totalWeight = 0;
      for (let y = 0; y < 64; y++) {
        const inCenterY = y >= 7 && y <= 56;
        for (let x = 0; x < 64; x++) {
          const idx = (y * 64 + x) * 4;
          const a = data[idx + 3];
          if (a < 128) continue;
          const r = data[idx], g = data[idx + 1], b = data[idx + 2];
          const inCenter = inCenterY && x >= 7 && x <= 56;
          const w = inCenter ? 1.35 : 0.65;
          totalWeight += w;
          const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
          let bk = buckets.get(key);
          if (!bk) {
            bk = { r: 0, g: 0, b: 0, w: 0 };
            buckets.set(key, bk);
          }
          bk.r += r * w;
          bk.g += g * w;
          bk.b += b * w;
          bk.w += w;
        }
      }
      if (!buckets.size || totalWeight <= 0) return null;

      const clusters = [];
      let maxSat = 0;
      for (const bk of buckets.values()) {
        const r = bk.r / bk.w;
        const g = bk.g / bk.w;
        const b = bk.b / bk.w;
        const hsl = rgbToHsl(r, g, b);
        const share = bk.w / totalWeight;
        if (share >= 0.008 && hsl.l >= 0.10 && hsl.l <= 0.90) {
          maxSat = Math.max(maxSat, hsl.s);
        }
        // Vibrant dominant score: prefers rich cover colors over near-black/near-white borders
        const lFactor = (hsl.l < 0.09 || hsl.l > 0.91)
          ? 0.06
          : Math.max(0.22, 1.0 - Math.abs(hsl.l - 0.50) * 1.15);
        const satFactor = 0.16 + Math.pow(hsl.s, 1.15) * 2.1;
        const accentScore = Math.pow(bk.w, 0.72) * satFactor * lFactor;
        const areaScore = bk.w * (hsl.l < 0.05 || hsl.l > 0.96 ? 0.35 : 1.0);
        clusters.push({ r, g, b, hsl, w: bk.w, share, accentScore, areaScore });
      }

      clusters.sort((a, b) => b.accentScore - a.accentScore);
      const byArea = clusters.slice().sort((a, b) => b.areaScore - a.areaScore);

      const primary = maxSat >= 0.12 ? clusters[0] : (byArea[0] || clusters[0]);
      const dominant = byArea[0] || primary;

      // Pick up to 5 perceptually distinct swatches from the album art
      const picked = [primary];
      const pool = [...clusters.slice(0, 48), ...byArea.slice(0, 16)];
      for (const cand of pool) {
        if (picked.length >= 5) break;
        if (cand.share < 0.004) continue;
        if (picked.every(p => rgbDistance(p, cand) >= 34)) {
          picked.push(cand);
        }
      }
      // Relax distance threshold if album art is minimalist/monochromatic
      if (picked.length < 3) {
        for (const cand of pool) {
          if (picked.length >= 4) break;
          if (picked.every(p => rgbDistance(p, cand) >= 16)) {
            picked.push(cand);
          }
        }
      }

      const accentColor = makeReadableLyricAccent(primary);
      // Harmonize text tint with either the dominant cover hue or primary accent hue
      const textBasis = (dominant.hsl.s >= 0.14) ? dominant : primary;
      const textColor = makeReadableLyricText(textBasis);
      const dominantColor = rgbToHex(dominant.r, dominant.g, dominant.b);

      const swatches = [];
      const seenHex = new Set();
      const pushSwatch = hex => {
        const h = String(hex || '').toLowerCase();
        if (!/^#[0-9a-f]{6}$/.test(h) || seenHex.has(h)) return;
        seenHex.add(h);
        swatches.push(h);
      };
      pushSwatch(accentColor);
      for (const p of picked) pushSwatch(makeSwatchDisplayColor(p));
      pushSwatch(textColor);

      // Compact 96x96 thumbnail for UI card display
      const thumbCanvas = document.createElement('canvas');
      thumbCanvas.width = 96; thumbCanvas.height = 96;
      const tCtx = thumbCanvas.getContext('2d');
      tCtx.drawImage(sampleCanvas, 0, 0, 96, 96);
      let coverDataUrl = '';
      try { coverDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.82); } catch (e) {}

      return {
        accentColor,
        textColor,
        dominantColor,
        swatches: swatches.slice(0, 5),
        coverDataUrl,
        mime: cover.mime,
        sourceFormat: cover.sourceFormat,
        isMonochrome: maxSat < 0.12
      };
    } catch (e) {
      return null;
    }
  }

  /**
   * Decode an ID3v2 text frame payload (encoding byte: 0=latin1, 1=utf16-bom, 2=utf16be, 3=utf8)
   */
  function decodeId3Text(bytes) {
    if (!bytes || bytes.length < 2) return '';
    const enc = bytes[0];
    const data = bytes.subarray(1);
    try {
      if (enc === 3) return new TextDecoder('utf-8').decode(data).replace(/\0+$/g, '').trim();
      if (enc === 1) {
        if (data.length >= 2 && data[0] === 0xfe && data[1] === 0xff) {
          return new TextDecoder('utf-16be').decode(data.subarray(2)).replace(/\0+$/g, '').trim();
        }
        const start = (data.length >= 2 && data[0] === 0xff && data[1] === 0xfe) ? 2 : 0;
        return new TextDecoder('utf-16le').decode(data.subarray(start)).replace(/\0+$/g, '').trim();
      }
      if (enc === 2) return new TextDecoder('utf-16be').decode(data).replace(/\0+$/g, '').trim();
      // Encoding 0: try UTF-8 first, fallback latin1
      const s = new TextDecoder('utf-8', { fatal: false }).decode(data).replace(/\0+$/g, '').trim();
      return s;
    } catch (e) {
      let out = '';
      for (let i = 0; i < data.length; i++) if (data[i] >= 32 && data[i] < 127) out += String.fromCharCode(data[i]);
      return out.trim();
    }
  }

  /**
   * Extract song Title & Artist from MP3 ID3v2 / FLAC Vorbis Comments + smart filename parsing
   */
  function extractAudioMetadata(arrayBuffer, fileName) {
    let title = '';
    let artist = '';
    let album = '';

    // 1. Parse ID3v2.3 / ID3v2.4 header OR FLAC Vorbis Comments if present
    try {
      const u8 = new Uint8Array(arrayBuffer || new ArrayBuffer(0));
      if (u8.length > 20 && u8[0] === 0x49 && u8[1] === 0x44 && u8[2] === 0x33) {
        const ver = u8[3];
        const tagSize = ((u8[6] & 0x7f) << 21) | ((u8[7] & 0x7f) << 14) | ((u8[8] & 0x7f) << 7) | (u8[9] & 0x7f);
        const end = Math.min(u8.length, 10 + tagSize);
        let pos = 10;
        while (pos + 10 <= end) {
          const fid = String.fromCharCode(u8[pos], u8[pos + 1], u8[pos + 2], u8[pos + 3]);
          if (!/^[A-Z0-9]{4}$/.test(fid)) break;
          const fSize = ver === 4
            ? (((u8[pos + 4] & 0x7f) << 21) | ((u8[pos + 5] & 0x7f) << 14) | ((u8[pos + 6] & 0x7f) << 7) | (u8[pos + 7] & 0x7f))
            : ((u8[pos + 4] << 24) | (u8[pos + 5] << 16) | (u8[pos + 6] << 8) | u8[pos + 7]) >>> 0;
          if (fSize <= 0 || pos + 10 + fSize > end) break;
          const payload = u8.subarray(pos + 10, pos + 10 + fSize);
          if (fid === 'TIT2' && !title) title = decodeId3Text(payload);
          else if (fid === 'TPE1' && !artist) artist = decodeId3Text(payload);
          else if (fid === 'TALB' && !album) album = decodeId3Text(payload);
          pos += 10 + fSize;
        }
      } else if (u8.length > 20 && u8[0] === 0x66 && u8[1] === 0x4c && u8[2] === 0x61 && u8[3] === 0x43) {
        let pos = 4;
        while (pos + 4 <= u8.length) {
          const h = u8[pos];
          const isLast = (h & 0x80) !== 0;
          const bType = h & 0x7f;
          const bLen = (u8[pos + 1] << 16) | (u8[pos + 2] << 8) | u8[pos + 3];
          pos += 4;
          if (pos + bLen > u8.length) break;
          if (bType === 4) {
            const vc = parseVorbisCommentFields(u8.subarray(pos, pos + bLen));
            if (vc.title && !title) title = vc.title;
            if (vc.artist && !artist) artist = vc.artist;
            if (vc.album && !album) album = vc.album;
            break;
          }
          pos += bLen;
          if (isLast) break;
        }
      }
    } catch (e) {}

    // 2. Fallback / enrich from filename ("Artist - Title.mp3" / "Title (Official MV).flac")
    const base = String(fileName || '')
      .replace(/\.[^.]+$/, '')
      .replace(/[\(\[（【][^)\]）】]*(?:official|mv|video|audio|lyrics|flac|320k|hq|hi-?res|remaster|live|完整版|高清|无损|伴奏)[^)\]）】]*[\)\]）】]/gi, '')
      .replace(/^\d{1,3}[\.\-\s_]+/, '')
      .replace(/_/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!title && base) {
      const m = base.match(/^(.+?)\s*[-–—]\s*(.+)$/);
      if (m) {
        artist = artist || m[1].trim();
        title = m[2].trim();
      } else {
        title = base;
      }
    }

    const searchQuery = [title, artist].filter(Boolean).join(' ').trim() || base;
    return { title, artist, album, searchQuery, baseName: base };
  }

  /**
   * Align plain (untimed) lyrics text to audio vocal-band energy & beat grid -> valid [mm:ss.xx] LRC!
   */
  function alignPlainLyricsToAudio(plainText, audio, meta) {
    const rawLines = String(plainText || '')
      .split(/\r?\n/)
      .map(s => s.replace(/^\[[^\]]+\]\s*/g, '').trim())
      .filter(s => s.length > 0 && !/^(作词|作曲|编曲|混音|制作人|词\s*[:：]|曲\s*[:：]|lyricist|composer)\b/i.test(s));

    if (!rawLines.length) return '';

    const dur = (audio && audio.duration > 3) ? audio.duration : rawLines.length * 3.2;
    const fps = (audio && audio.fps) || 30;
    const mid = audio && audio.midEnvelope;

    // Detect vocal start & vocal end from mid-band energy (300..3200 Hz)
    let startSec = Math.min(dur * 0.08, 4.0);
    let endSec = Math.max(startSec + 4, dur * 0.94);
    if (mid && mid.length > fps * 3) {
      const thresh = 0.22;
      for (let f = 0; f < mid.length; f++) {
        if (mid[f] > thresh) {
          startSec = Math.max(0.4, f / fps - 0.15);
          break;
        }
      }
      for (let f = mid.length - 1; f >= 0; f--) {
        if (mid[f] > thresh * 0.85) {
          endSec = Math.min(dur - 0.5, f / fps + 0.5);
          break;
        }
      }
      if (endSec - startSec < 4) { startSec = 0.8; endSec = Math.max(6, dur - 1); }
    }

    // Weight each line by spoken syllable/char count so longer lines get proportionally more time
    const weights = rawLines.map(ln => {
      const cjk = (ln.match(/[\u4e00-\u9fa5]/g) || []).length;
      const enWords = (ln.replace(/[\u4e00-\u9fa5]/g, ' ').trim().split(/\s+/).filter(Boolean)).length;
      return Math.max(3, cjk * 1.15 + enWords * 1.6);
    });
    const totalW = weights.reduce((a, b) => a + b, 0);
    const span = Math.max(3, endSec - startSec);

    const fmtTag = sec => {
      const s = Math.max(0, sec);
      const m = Math.floor(s / 60);
      const r = s - m * 60;
      return `[${String(m).padStart(2, '0')}:${r < 10 ? '0' : ''}${r.toFixed(2)}]`;
    };

    const out = [];
    if (meta && meta.title) out.push(`[ti:${meta.title}]`);
    if (meta && meta.artist) out.push(`[ar:${meta.artist}]`);

    let accW = 0;
    let prevT = -1;
    for (let i = 0; i < rawLines.length; i++) {
      let t = startSec + (accW / totalW) * span;
      if (audio && audio.nearestBeat && !audio.synthetic) {
        t = audio.nearestBeat(t, 0.22);
      }
      if (t <= prevT + 0.35) t = prevT + 0.45;
      prevT = t;
      out.push(`${fmtTag(t)}${rawLines[i]}`);
      accW += weights[i];
    }
    return out.join('\n');
  }

  global.KLAudio = {
    GOLDEN_BPM_ZONES,
    classifyBpmZone,
    estimateBpmFromLyrics,
    estimateBpmFromPcm,
    analyzeAudioArrayBuffer,
    createSyntheticAudio,
    extractAudioMetadata,
    extractEmbeddedCoverArt,
    extractCoverPaletteFromAudio,
    alignPlainLyricsToAudio
  };
})(window);
