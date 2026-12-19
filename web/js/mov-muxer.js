/**
 * Pure-JS QuickTime (.mov) RGBA PNG Alpha Muxer & WebM Export Helper
 * Produces 100% Jianying Pro 12.0.0 native Alpha-channel transparent .mov video
 * (QuickTime 'png ' codec, 32-bit RGBA depth, 64-bit co64 offsets) with ZERO FFmpeg!
 */
(function (global) {
  'use strict';

  function strBytes(s) {
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
    return out;
  }

  function concatBuffers(arr) {
    let total = 0;
    for (const a of arr) total += a.byteLength;
    const out = new Uint8Array(total);
    let pos = 0;
    for (const a of arr) {
      out.set(a, pos);
      pos += a.byteLength;
    }
    return out;
  }

  function u16(v) { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v, false); return b; }
  function i16(v) { const b = new Uint8Array(2); new DataView(b.buffer).setInt16(0, v, false); return b; }
  function u32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0, false); return b; }
  function u64(v) {
    const b = new Uint8Array(8);
    const dv = new DataView(b.buffer);
    const hi = Math.floor(v / 4294967296);
    const lo = v >>> 0;
    dv.setUint32(0, hi >>> 0, false);
    dv.setUint32(4, lo, false);
    return b;
  }

  function atom(type, payloadParts) {
    const body = payloadParts instanceof Uint8Array ? payloadParts : concatBuffers(payloadParts);
    return concatBuffers([u32(8 + body.byteLength), strBytes(type), body]);
  }

  function fullAtom(type, version, flags, payloadParts) {
    const vf = ((version & 0xff) << 24) | (flags & 0xffffff);
    const body = payloadParts instanceof Uint8Array ? payloadParts : concatBuffers(payloadParts);
    return atom(type, [u32(vf), body]);
  }

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32Bytes(buf, start, len) {
    let c = 0xffffffff;
    const end = start + len;
    for (let i = start; i < end; i++) {
      c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function makePngChunk(typeStr, data) {
    const len = data ? data.byteLength : 0;
    const out = new Uint8Array(12 + len);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, len >>> 0, false);
    for (let i = 0; i < 4; i++) out[4 + i] = typeStr.charCodeAt(i) & 0xff;
    if (len > 0) out.set(data, 8);
    dv.setUint32(8 + len, crc32Bytes(out, 4, 4 + len), false);
    return out;
  }

  const PNG_SIG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const PNG_IEND = makePngChunk('IEND', null);

  async function deflateZlib(rawBytes) {
    const cs = new CompressionStream('deflate');
    const writer = cs.writable.getWriter();
    writer.write(rawBytes);
    writer.close();
    const reader = cs.readable.getReader();
    const parts = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      parts.push(value);
      total += value.byteLength;
    }
    const out = new Uint8Array(total);
    let pos = 0;
    for (const p of parts) {
      out.set(p, pos);
      pos += p.byteLength;
    }
    return out;
  }

  /**
   * Encode Canvas 2D RGBA pixels into a QuickTime-native Premultiplied-Black RGBA PNG!
   * Fixes Jianying Pro 12.0.0 straight-vs-premultiplied alpha explosion where faint glow/shadow
   * pixels (alpha 1..80) blew up into solid glowing halos and faint hairlines turned stark white.
   */
  async function encodePremultipliedPng(ctx, width, height, scanBuf, ihdrChunk) {
    const src = ctx.getImageData(0, 0, width, height).data;
    const rowBytes = width * 4;
    let sp = 0;
    let dp = 0;
    for (let y = 0; y < height; y++) {
      // PNG Filter Type 1 (Sub): keeps transparent spans & solid color spans as zeros for fast, compact zlib!
      scanBuf[dp++] = 1;
      let pr = 0, pg = 0, pb = 0, pa = 0;
      for (let x = 0; x < width; x++) {
        let r = src[sp];
        let g = src[sp + 1];
        let b = src[sp + 2];
        const a = src[sp + 3];
        sp += 4;
        if (a === 0) {
          r = 0; g = 0; b = 0;
        } else if (a < 255) {
          let t = r * a + 128; r = (t + (t >> 8)) >> 8;
          t = g * a + 128; g = (t + (t >> 8)) >> 8;
          t = b * a + 128; b = (t + (t >> 8)) >> 8;
        }
        scanBuf[dp] = (r - pr) & 0xff;
        scanBuf[dp + 1] = (g - pg) & 0xff;
        scanBuf[dp + 2] = (b - pb) & 0xff;
        scanBuf[dp + 3] = (a - pa) & 0xff;
        dp += 4;
        pr = r; pg = g; pb = b; pa = a;
      }
    }
    // Pass an independent view slice to CompressionStream so concurrent slots never race on scanBuf
    const compressed = await deflateZlib(scanBuf.subarray(0, height * (1 + rowBytes)));
    const idatChunk = makePngChunk('IDAT', compressed);
    return concatBuffers([PNG_SIG, ihdrChunk, idatChunk, PNG_IEND]);
  }

  function buildIhdrChunk(width, height) {
    const ihdr = new Uint8Array(13);
    const dv = new DataView(ihdr.buffer);
    dv.setUint32(0, width >>> 0, false);
    dv.setUint32(4, height >>> 0, false);
    ihdr[8] = 8; // 8-bit depth
    ihdr[9] = 6; // RGBA truecolor with alpha
    ihdr[10] = 0; // deflate
    ihdr[11] = 0; // adaptive filter
    ihdr[12] = 0; // non-interlaced
    return makePngChunk('IHDR', ihdr);
  }

  function unityMatrix() {
    return concatBuffers([
      u32(0x00010000), u32(0), u32(0),
      u32(0), u32(0x00010000), u32(0),
      u32(0), u32(0), u32(0x40000000)
    ]);
  }

  /**
   * Build the QuickTime ftyp header (20 bytes) + 16-byte extended 64-bit mdat header placeholder.
   * Total header before frame 0 = 36 bytes.
   */
  function buildMovPrefix(mdatTotalSize) {
    const ftyp = atom('ftyp', [
      strBytes('qt  '),
      u32(0x00000200),
      strBytes('qt  ')
    ]);
    // 64-bit extended size mdat header: size=1, type='mdat', uint64 totalSize
    const mdatHdr = concatBuffers([
      u32(1),
      strBytes('mdat'),
      u64(16 + (mdatTotalSize || 0))
    ]);
    return concatBuffers([ftyp, mdatHdr]); // 20 + 16 = 36 bytes
  }

  /**
   * Build the complete `moov` atom given frame sizes and absolute file offsets.
   */
  function buildMovMoov({ width, height, fps, frameSizes, frameOffsets }) {
    const n = frameSizes.length;
    const timescale = Math.round(fps * 1000);
    const sampleDelta = 1000;
    const duration = n * sampleDelta;

    const mvhd = fullAtom('mvhd', 0, 0, [
      u32(0), u32(0),           // creation / mod time
      u32(timescale),
      u32(duration),
      u32(0x00010000),          // preferred rate 1.0
      u16(0x0100),              // preferred volume 1.0
      new Uint8Array(10),       // reserved
      unityMatrix(),
      new Uint8Array(24),       // pre_defined
      u32(2)                    // next_track_id
    ]);

    const tkhd = fullAtom('tkhd', 0, 3, [
      u32(0), u32(0),
      u32(1),                   // track_id
      u32(0),
      u32(duration),
      new Uint8Array(8),
      u16(0), u16(0), u16(0), u16(0),
      unityMatrix(),
      u32((width & 0xffff) << 16),
      u32((height & 0xffff) << 16)
    ]);

    const mdhd = fullAtom('mdhd', 0, 0, [
      u32(0), u32(0),
      u32(timescale),
      u32(duration),
      u16(0x55c4),              // language 'und'
      u16(0)
    ]);

    const hdlr = fullAtom('hdlr', 0, 0, [
      strBytes('mhlr'),
      strBytes('vide'),
      u32(0), u32(0), u32(0),
      new Uint8Array([12]),
      strBytes('VideoHandler')
    ]);

    // graphicsmode = 0x0102 (QuickTime premulBlackAlpha) matches premultiplied RGBA PNG frames & Jianying Pro 12.0.0!
    const vmhd = fullAtom('vmhd', 0, 1, [
      u16(0x0102), u16(0), u16(0), u16(0)
    ]);

    const dref = fullAtom('dref', 0, 0, [
      u32(1),
      fullAtom('alis', 0, 1, new Uint8Array(0))
    ]);
    const dinf = atom('dinf', [dref]);

    // Video Sample Description for Apple QuickTime PNG (32-bit RGBA with Alpha!)
    const compName = new Uint8Array(32);
    compName[0] = 3; compName[1] = 80; compName[2] = 78; compName[3] = 71; // "\x03PNG"
    const pngEntry = atom('png ', [
      new Uint8Array(6),        // reserved
      u16(1),                   // data_reference_index
      u16(0), u16(0),           // version, revision
      strBytes('appl'),         // vendor
      u32(0), u32(512),         // temporal/spatial quality
      u16(width), u16(height),
      u32(0x00480000),          // 72 dpi horiz
      u32(0x00480000),          // 72 dpi vert
      u32(0),                   // data size
      u16(1),                   // frame count
      compName,
      u16(32),                  // DEPTH = 32 -> RGBA 8-bit WITH TRUE ALPHA CHANNEL!
      i16(-1)                   // color_table_id = -1 (no palette)
    ]);

    const stsd = fullAtom('stsd', 0, 0, [u32(1), pngEntry]);
    const stts = fullAtom('stts', 0, 0, [u32(1), u32(n), u32(sampleDelta)]);
    const stsc = fullAtom('stsc', 0, 0, [u32(1), u32(1), u32(1), u32(1)]);

    const stszBody = new Uint8Array(8 + n * 4);
    const stszDv = new DataView(stszBody.buffer);
    stszDv.setUint32(0, 0, false); // variable sample size
    stszDv.setUint32(4, n, false);
    for (let i = 0; i < n; i++) stszDv.setUint32(8 + i * 4, frameSizes[i] >>> 0, false);
    const stsz = fullAtom('stsz', 0, 0, stszBody);

    const co64Body = new Uint8Array(4 + n * 8);
    const co64Dv = new DataView(co64Body.buffer);
    co64Dv.setUint32(0, n, false);
    for (let i = 0; i < n; i++) {
      const off = frameOffsets[i];
      co64Dv.setUint32(4 + i * 8, Math.floor(off / 4294967296) >>> 0, false);
      co64Dv.setUint32(8 + i * 8, off >>> 0, false);
    }
    const co64 = fullAtom('co64', 0, 0, co64Body);

    const stbl = atom('stbl', [stsd, stts, stsc, stsz, co64]);
    const minf = atom('minf', [vmhd, dinf, stbl]);
    const mdia = atom('mdia', [mdhd, hdlr, minf]);
    const trak = atom('trak', [tkhd, mdia]);
    return atom('moov', [mvhd, trak]);
  }

  /**
   * Render plan frame-by-frame to a true RGBA Alpha QuickTime .mov!
   * Accelerated with:
   *   1) 4-slot concurrent OffscreenCanvas GPU-draw + multi-threaded PNG encoding pipeline
   *   2) Smart empty-frame deduplication (silent/blank gaps share 1 cached transparent PNG offset -> 0ms encode, 0 extra bytes!)
   */
  async function renderAlphaMov({ plan, audio, fps = 30, startTime = 0, endTime = null, onlyLineId = null, unitFilter = null, allowBgPanels = false, onProgress, isCancelled, streamWriter }) {
    const W = plan.width;
    const H = plan.height;
    const t0 = Math.max(0, startTime);
    const t1 = endTime != null ? endTime : plan.totalDuration;
    const dur = Math.max(0.5, t1 - t0);
    const totalFrames = Math.max(1, Math.ceil(dur * fps));

    const useOffscreen = typeof OffscreenCanvas !== 'undefined';
    const usePremulPng = typeof CompressionStream !== 'undefined';
    const ihdrChunk = usePremulPng ? buildIhdrChunk(W, H) : null;
    const slotsCount = useOffscreen ? 4 : 1;
    const slots = [];
    for (let s = 0; s < slotsCount; s++) {
      const cv = useOffscreen ? new OffscreenCanvas(W, H) : document.createElement('canvas');
      cv.width = W; cv.height = H;
      slots.push({
        cv,
        ctx: cv.getContext('2d', { alpha: true, willReadFrequently: usePremulPng }),
        scanBuf: usePremulPng ? new Uint8Array(H * (1 + W * 4)) : null
      });
    }

    const encodeSlotPng = slot => {
      if (usePremulPng) {
        return encodePremultipliedPng(slot.ctx, W, H, slot.scanBuf, ihdrChunk);
      }
      if (useOffscreen && slot.cv.convertToBlob) {
        return slot.cv.convertToBlob({ type: 'image/png' }).then(b => b.arrayBuffer()).then(ab => new Uint8Array(ab));
      }
      return new Promise((resolve, reject) => {
        slot.cv.toBlob(async blob => {
          if (!blob) return reject(new Error('PNG 编码失败'));
          resolve(new Uint8Array(await blob.arrayBuffer()));
        }, 'image/png');
      });
    };

    // Quick check whether a timestamp has ZERO visible lyrics (purely transparent blank frame)
    const targetLines = onlyLineId != null
      ? (plan.lines || []).filter(l => l.id === onlyLineId)
      : (plan.lines || []);
    const isFrameBlank = t => {
      for (let i = 0; i < targetLines.length; i++) {
        const L = targetLines[i];
        const s0 = (L.enterStart != null ? L.enterStart : L.t) - 0.02;
        const s1 = (L.exitEnd != null ? L.exitEnd : L.end) + 0.02;
        if (t >= s0 && t <= s1) return false;
      }
      return true;
    };

    const prefix = buildMovPrefix(0);
    let cursor = prefix.byteLength; // 36
    let mdatPayloadBytes = 0;
    let emptyFrameOffset = -1;
    let emptyFrameSize = 0;
    let skippedEmptyCount = 0;

    const frameSizes = new Uint32Array(totalFrames);
    const frameOffsets = new Float64Array(totalFrames);
    const memChunks = streamWriter ? null : [prefix];

    if (streamWriter) {
      await streamWriter.init(prefix);
    }

    let batch = [];
    let batchBytes = 0;
    const flushBatch = async () => {
      if (!batch.length) return;
      const merged = concatBuffers(batch);
      await streamWriter.append(merged);
      batch = [];
      batchBytes = 0;
    };

    const wallStart = performance.now();

    // Process in concurrent waves of `slotsCount` frames (GPU draw + parallel C++ libpng compression)
    for (let base = 0; base < totalFrames; base += slotsCount) {
      if (isCancelled && isCancelled()) {
        if (streamWriter && streamWriter.abort) await streamWriter.abort();
        throw new Error('USER_CANCELLED');
      }

      const waveLen = Math.min(slotsCount, totalFrames - base);
      const waveTasks = [];

      for (let j = 0; j < waveLen; j++) {
        const f = base + j;
        const t = t0 + f / fps;
        if (isFrameBlank(t) && emptyFrameOffset >= 0) {
          waveTasks.push(Promise.resolve({ f, t, reusedBlank: true }));
        } else {
          const slot = slots[j];
          const blank = isFrameBlank(t);
          if (blank) {
            slot.ctx.clearRect(0, 0, W, H);
          } else {
            global.KLRenderer.renderFrame(slot.ctx, plan, t, {
              bgMode: 'transparent',
              audio,
              showSafeGuides: false,
              allowBgPanels,
              onlyLineId,
              unitFilter
            });
          }
          waveTasks.push(encodeSlotPng(slot).then(pngBytes => ({ f, t, pngBytes, blank })));
        }
      }

      const results = await Promise.all(waveTasks);
      for (const r of results) {
        if (r.reusedBlank || (r.blank && emptyFrameOffset >= 0)) {
          frameOffsets[r.f] = emptyFrameOffset;
          frameSizes[r.f] = emptyFrameSize;
          skippedEmptyCount++;
          continue;
        }
        const pngBytes = r.pngBytes;
        frameOffsets[r.f] = cursor;
        frameSizes[r.f] = pngBytes.byteLength;
        if (r.blank && emptyFrameOffset < 0) {
          emptyFrameOffset = cursor;
          emptyFrameSize = pngBytes.byteLength;
        }
        cursor += pngBytes.byteLength;
        mdatPayloadBytes += pngBytes.byteLength;

        if (streamWriter) {
          batch.push(pngBytes);
          batchBytes += pngBytes.byteLength;
          if (batch.length >= 20 || batchBytes >= 4 * 1024 * 1024) {
            await flushBatch();
          }
        } else {
          memChunks.push(pngBytes);
        }
      }

      const done = base + waveLen;
      if (onProgress) {
        const elapsed = Math.max(0.05, (performance.now() - wallStart) / 1000);
        onProgress(done, totalFrames, t0 + (done - 1) / fps, Math.round(done / elapsed), false);
      }
      await new Promise(r => setTimeout(r, 0));
    }

    if (streamWriter) {
      await flushBatch();
    }

    const moov = buildMovMoov({ width: W, height: H, fps, frameSizes, frameOffsets });
    const finalPrefix = buildMovPrefix(mdatPayloadBytes);
    const totalElapsed = Math.max(0.05, (performance.now() - wallStart) / 1000);

    if (streamWriter) {
      const res = await streamWriter.finish(finalPrefix, moov);
      return { streamed: true, totalFrames, skippedEmptyCount, avgFps: Math.round(totalFrames / totalElapsed), duration: dur, bytes: cursor + moov.byteLength, result: res };
    } else {
      memChunks[0] = finalPrefix;
      memChunks.push(moov);
      const blob = new Blob(memChunks, { type: 'video/quicktime' });
      return { streamed: false, totalFrames, skippedEmptyCount, avgFps: Math.round(totalFrames / totalElapsed), duration: dur, bytes: blob.size, blob };
    }
  }

  /**
   * Fast MediaRecorder WebM export (VP9 Alpha or Black-Screen Screen-Blend)
   */
  async function renderFastWebm({ plan, audio, fps = 30, blackScreen = false, allowBgPanels = false, onProgress, isCancelled }) {
    const W = plan.width;
    const H = plan.height;
    const dur = plan.totalDuration;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d', { alpha: !blackScreen });

    const mimeCandidates = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm'
    ];
    const mimeType = mimeCandidates.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || 'video/webm';
    const stream = canvas.captureStream(fps);
    const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 14_000_000 });
    const chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data); };

    const donePromise = new Promise(resolve => {
      rec.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    });

    rec.start(200);
    const tStartWall = performance.now();
    const totalFrames = Math.ceil(dur * fps);

    return await new Promise((resolve, reject) => {
      function step() {
        if (isCancelled && isCancelled()) {
          try { rec.stop(); } catch (e) {}
          return reject(new Error('USER_CANCELLED'));
        }
        const elapsed = (performance.now() - tStartWall) / 1000;
        const t = Math.min(dur, elapsed);
        global.KLRenderer.renderFrame(ctx, plan, t, {
          bgMode: blackScreen ? 'black' : 'transparent',
          audio,
          showSafeGuides: false,
          allowBgPanels
        });
        if (onProgress) onProgress(Math.min(totalFrames, Math.floor(t * fps)), totalFrames, t);
        if (elapsed < dur + 0.08) {
          requestAnimationFrame(step);
        } else {
          rec.stop();
          donePromise.then(blob => resolve({ blob, duration: dur, totalFrames, mimeType }));
        }
      }
      requestAnimationFrame(step);
    });
  }

  global.KLMovMuxer = {
    buildMovPrefix,
    buildMovMoov,
    renderAlphaMov,
    renderFastWebm
  };
})(window);
