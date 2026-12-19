/**
 * WebCodecs GPU Hardware-Accelerated H.264 MP4 Encoder & Pure-JS ISO BMFF Muxer
 * Leverages Windows Media Foundation -> NVIDIA NVENC / AMD AMF / Intel QSV directly from Chrome/Edge
 * via `VideoEncoder({ hardwareAcceleration: 'prefer-hardware' })` at 10x-20x offline speed (zero FFmpeg!).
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
    for (const a of arr) { out.set(a, pos); pos += a.byteLength; }
    return out;
  }

  function u16(v) { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v, false); return b; }
  function u32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0, false); return b; }
  function u64(v) {
    const b = new Uint8Array(8);
    const dv = new DataView(b.buffer);
    dv.setUint32(0, Math.floor(v / 4294967296) >>> 0, false);
    dv.setUint32(4, v >>> 0, false);
    return b;
  }

  function box(type, parts) {
    const body = parts instanceof Uint8Array ? parts : concatBuffers(parts);
    return concatBuffers([u32(8 + body.byteLength), strBytes(type), body]);
  }

  function fullBox(type, version, flags, parts) {
    const vf = ((version & 0xff) << 24) | (flags & 0xffffff);
    const body = parts instanceof Uint8Array ? parts : concatBuffers(parts);
    return box(type, [u32(vf), body]);
  }

  function unityMatrix() {
    return concatBuffers([
      u32(0x00010000), u32(0), u32(0),
      u32(0), u32(0x00010000), u32(0),
      u32(0), u32(0), u32(0x40000000)
    ]);
  }

  /**
   * Detect GPU renderer string via WebGL debug extension
   */
  function detectGpuName() {
    try {
      const cv = document.createElement('canvas');
      const gl = cv.getContext('webgl2') || cv.getContext('webgl');
      if (!gl) return '';
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (!ext) return '';
      return String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    } catch (e) {
      return '';
    }
  }

  /**
   * Probe WebCodecs GPU Hardware H.264 support (NVENC / AMF / QSV)
   */
  async function probeGpuSupport(width = 1920, height = 1080, fps = 30) {
    const gpuName = detectGpuName();
    if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
      return { supported: false, hardware: false, gpuName, codec: null, reason: '当前浏览器不支持 WebCodecs' };
    }

    // Even dimensions required by H.264
    const w = width & ~1, h = height & ~1;
    // Level 4.2 / 5.0 / 4.0 High, Main & Baseline profiles (4.2/5.0 support 1080p@60fps)
    const codecs = ['avc1.64002a', 'avc1.640032', 'avc1.640028', 'avc1.4d002a', 'avc1.4d0028', 'avc1.42e028'];
    const bitrate = fps >= 50 ? 22_000_000 : fps <= 25 ? 14_000_000 : 16_000_000;

    for (const accel of ['prefer-hardware', 'no-preference']) {
      for (const codec of codecs) {
        const cfg = {
          codec,
          width: w,
          height: h,
          framerate: fps,
          bitrate,
          avc: { format: 'avc' },
          hardwareAcceleration: accel,
          // 'realtime' disables B-frame reordering (PTS === DTS) & maximizes NVENC/AMF/QSV throughput
          latencyMode: 'realtime'
        };
        try {
          const res = await VideoEncoder.isConfigSupported(cfg);
          if (res && res.supported) {
            return {
              supported: true,
              hardware: accel === 'prefer-hardware',
              gpuName,
              codec,
              config: cfg
            };
          }
        } catch (e) {}
      }
    }
    return { supported: false, hardware: false, gpuName, codec: null, reason: '未找到可用的 H.264 编码器' };
  }

  /**
   * Build ISO BMFF MP4 prefix: ftyp (32 bytes) + 64-bit extended mdat header (16 bytes) = 48 bytes
   */
  function buildMp4Prefix(mdatPayloadBytes) {
    const ftyp = box('ftyp', [
      strBytes('isom'),
      u32(0x00000200),
      strBytes('isom'),
      strBytes('iso2'),
      strBytes('avc1'),
      strBytes('mp41')
    ]); // 8 + 24 = 32 bytes
    const mdatHdr = concatBuffers([
      u32(1),
      strBytes('mdat'),
      u64(16 + (mdatPayloadBytes || 0))
    ]); // 16 bytes
    return concatBuffers([ftyp, mdatHdr]); // 48 bytes total
  }

  /**
   * Build complete MP4 `moov` atom for H.264 (avc1 + avcC + stss keyframes + co64 offsets)
   */
  function buildMp4Moov({ width, height, fps, avcCBytes, sampleSizes, sampleOffsets, keyFrameIndices }) {
    const n = sampleSizes.length;
    const timescale = Math.round(fps * 1000);
    const sampleDelta = 1000;
    const duration = n * sampleDelta;

    const mvhd = fullBox('mvhd', 0, 0, [
      u32(0), u32(0),
      u32(timescale),
      u32(duration),
      u32(0x00010000),
      u16(0x0100),
      new Uint8Array(10),
      unityMatrix(),
      new Uint8Array(24),
      u32(2)
    ]);

    const tkhd = fullBox('tkhd', 0, 3, [
      u32(0), u32(0),
      u32(1),
      u32(0),
      u32(duration),
      new Uint8Array(8),
      u16(0), u16(0), u16(0), u16(0),
      unityMatrix(),
      u32((width & 0xffff) << 16),
      u32((height & 0xffff) << 16)
    ]);

    const mdhd = fullBox('mdhd', 0, 0, [
      u32(0), u32(0),
      u32(timescale),
      u32(duration),
      u16(0x55c4),
      u16(0)
    ]);

    const hdlr = fullBox('hdlr', 0, 0, [
      u32(0),
      strBytes('vide'),
      u32(0), u32(0), u32(0),
      strBytes('VideoHandler\0')
    ]);

    const vmhd = fullBox('vmhd', 0, 1, [u16(0), u16(0), u16(0), u16(0)]);
    const dref = fullBox('dref', 0, 0, [u32(1), fullBox('url ', 0, 1, new Uint8Array(0))]);
    const dinf = box('dinf', [dref]);

    const avcC = box('avcC', avcCBytes);
    const colr = box('colr', [strBytes('nclx'), u16(1), u16(1), u16(1), new Uint8Array([0])]); // BT.709
    const avc1 = box('avc1', [
      new Uint8Array(6),
      u16(1),
      u16(0), u16(0),
      u32(0), u32(0), u32(0),
      u16(width), u16(height),
      u32(0x00480000),
      u32(0x00480000),
      u32(0),
      u16(1),
      new Uint8Array(32),
      u16(0x0018), // depth = 24
      u16(0xffff),
      avcC,
      colr
    ]);

    const stsd = fullBox('stsd', 0, 0, [u32(1), avc1]);
    const stts = fullBox('stts', 0, 0, [u32(1), u32(n), u32(sampleDelta)]);

    // Sync samples (keyframes, 1-based indices)
    const kfList = keyFrameIndices.length ? keyFrameIndices : [1];
    const stssBody = new Uint8Array(4 + kfList.length * 4);
    const stssDv = new DataView(stssBody.buffer);
    stssDv.setUint32(0, kfList.length, false);
    for (let i = 0; i < kfList.length; i++) stssDv.setUint32(4 + i * 4, kfList[i] >>> 0, false);
    const stss = fullBox('stss', 0, 0, stssBody);

    const stsc = fullBox('stsc', 0, 0, [u32(1), u32(1), u32(1), u32(1)]);

    const stszBody = new Uint8Array(8 + n * 4);
    const stszDv = new DataView(stszBody.buffer);
    stszDv.setUint32(0, 0, false);
    stszDv.setUint32(4, n, false);
    for (let i = 0; i < n; i++) stszDv.setUint32(8 + i * 4, sampleSizes[i] >>> 0, false);
    const stsz = fullBox('stsz', 0, 0, stszBody);

    const co64Body = new Uint8Array(4 + n * 8);
    const co64Dv = new DataView(co64Body.buffer);
    co64Dv.setUint32(0, n, false);
    for (let i = 0; i < n; i++) {
      const off = sampleOffsets[i];
      co64Dv.setUint32(4 + i * 8, Math.floor(off / 4294967296) >>> 0, false);
      co64Dv.setUint32(8 + i * 8, off >>> 0, false);
    }
    const co64 = fullBox('co64', 0, 0, co64Body);

    const stbl = box('stbl', [stsd, stts, stss, stsc, stsz, co64]);
    const minf = box('minf', [vmhd, dinf, stbl]);
    const mdia = box('mdia', [mdhd, hdlr, minf]);
    const trak = box('trak', [tkhd, mdia]);
    return box('moov', [mvhd, trak]);
  }

  /**
   * Render entire timeline using GPU Hardware-Accelerated WebCodecs H.264 Encoder -> MP4!
   * @param bgStyle: 'black_screen' (黑底滤色) | 'green_chroma' (绿幕抠像) | 'dark_full' (含暗色氛围底)
   */
  async function renderGpuMp4({
    plan,
    audio,
    fps = 30,
    startTime = 0,
    endTime = null,
    onlyLineId = null,
    unitFilter = null,
    bgStyle = 'black_screen',
    allowBgPanels = false,
    onProgress,
    isCancelled,
    streamWriter
  }) {
    const W = plan.width & ~1;
    const H = plan.height & ~1;
    const probe = await probeGpuSupport(W, H, fps);
    if (!probe.supported) {
      throw new Error(probe.reason || '当前环境不支持 WebCodecs GPU 硬件编码');
    }

    const t0 = Math.max(0, startTime);
    const t1 = endTime != null ? endTime : plan.totalDuration;
    const dur = Math.max(0.5, t1 - t0);
    const totalFrames = Math.max(1, Math.ceil(dur * fps));
    const frameDurUs = Math.round(1_000_000 / fps);

    // GPU-backed Canvas (do NOT set willReadFrequently!)
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d', { alpha: false });

    const prefix0 = buildMp4Prefix(0);
    let cursor = prefix0.byteLength; // 48
    let mdatBytes = 0;

    const sampleSizes = [];
    const sampleOffsets = [];
    const keyFrameIndices = [];
    let avcCBytes = null;
    const memChunks = streamWriter ? null : [prefix0];

    if (streamWriter) {
      await streamWriter.init(prefix0);
    }

    let writeQueue = Promise.resolve();
    let batch = [];
    let batchBytes = 0;
    const enqueueFlush = (force) => {
      if (!streamWriter || !batch.length) return;
      if (!force && batch.length < 30 && batchBytes < 4 * 1024 * 1024) return;
      const toSend = concatBuffers(batch);
      batch = [];
      batchBytes = 0;
      writeQueue = writeQueue.then(() => streamWriter.append(toSend));
    };

    let encodeErr = null;
    const encoder = new VideoEncoder({
      output: (chunk, meta) => {
        if (!avcCBytes && meta && meta.decoderConfig && meta.decoderConfig.description) {
          const d = meta.decoderConfig.description;
          avcCBytes = d instanceof ArrayBuffer ? new Uint8Array(d) : new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
        }
        const bytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);

        const sampleIndex1Based = sampleSizes.length + 1;
        if (chunk.type === 'key') keyFrameIndices.push(sampleIndex1Based);
        sampleOffsets.push(cursor);
        sampleSizes.push(bytes.byteLength);
        cursor += bytes.byteLength;
        mdatBytes += bytes.byteLength;

        if (streamWriter) {
          batch.push(bytes);
          batchBytes += bytes.byteLength;
          enqueueFlush(false);
        } else {
          memChunks.push(bytes);
        }
      },
      error: e => { encodeErr = e; }
    });

    encoder.configure(probe.config);

    const wallStart = performance.now();
    const keyInterval = Math.max(15, fps * 2);

    // Unthrottled yield via MessageChannel (avoids Chromium/Edge 60s background-tab setTimeout throttling)
    const yieldCh = typeof MessageChannel !== 'undefined' ? new MessageChannel() : null;
    const yieldNow = () => new Promise(resolve => {
      if (yieldCh) {
        yieldCh.port1.onmessage = () => resolve();
        yieldCh.port2.postMessage(0);
      } else {
        setTimeout(resolve, 0);
      }
    });
    const waitDequeue = () => new Promise(resolve => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        encoder.ondequeue = null;
        resolve();
      };
      encoder.ondequeue = finish;
      if (yieldCh) {
        yieldCh.port1.onmessage = finish;
        yieldCh.port2.postMessage(0);
      } else {
        setTimeout(finish, 2);
      }
    });

    try {
      for (let f = 0; f < totalFrames; f++) {
        if (encodeErr) throw encodeErr;
        if (isCancelled && isCancelled()) {
          try { encoder.close(); } catch (e) {}
          if (streamWriter && streamWriter.abort) {
            try { await streamWriter.abort(); } catch (e) {}
          }
          throw new Error('USER_CANCELLED');
        }

        // Backpressure so GPU encoder queue stays smooth without spiking VRAM
        while (encoder.encodeQueueSize > 10) {
          if (isCancelled && isCancelled()) {
            try { encoder.close(); } catch (e) {}
            if (streamWriter && streamWriter.abort) {
              try { await streamWriter.abort(); } catch (e) {}
            }
            throw new Error('USER_CANCELLED');
          }
          await waitDequeue();
          if (encodeErr) throw encodeErr;
        }

        const t = t0 + f / fps;
        const renderBgMode = bgStyle === 'green_chroma' ? 'green'
          : bgStyle === 'dark_full' ? 'dark'
          : 'black';
        global.KLRenderer.renderFrame(ctx, plan, t, {
          bgMode: renderBgMode,
          audio,
          showSafeGuides: false,
          allowBgPanels,
          onlyLineId,
          unitFilter
        });

        // Zero-copy GPU VideoFrame directly from Canvas texture!
        const frame = new VideoFrame(canvas, {
          timestamp: f * frameDurUs,
          duration: frameDurUs
        });
        try {
          encoder.encode(frame, { keyFrame: (f % keyInterval === 0) });
        } finally {
          frame.close();
        }

        if (onProgress && (f % 4 === 0 || f === totalFrames - 1)) {
          const elapsedSec = Math.max(0.05, (performance.now() - wallStart) / 1000);
          const speedFps = Math.round((f + 1) / elapsedSec);
          onProgress(f + 1, totalFrames, t, speedFps, probe.hardware);
        }
        if (f % 8 === 0) await yieldNow();
      }
    } finally {
      if (yieldCh) {
        try { yieldCh.port1.close(); yieldCh.port2.close(); } catch (e) {}
      }
    }

    await encoder.flush();
    encoder.close();
    if (encodeErr) throw encodeErr;

    if (!avcCBytes) {
      throw new Error('GPU 编码器未输出 avcC 配置头');
    }

    if (streamWriter) {
      enqueueFlush(true);
      await writeQueue;
    }

    const moov = buildMp4Moov({
      width: W,
      height: H,
      fps,
      avcCBytes,
      sampleSizes,
      sampleOffsets,
      keyFrameIndices
    });
    const finalPrefix = buildMp4Prefix(mdatBytes);
    const elapsedTotal = Math.max(0.05, (performance.now() - wallStart) / 1000);

    if (streamWriter) {
      const res = await streamWriter.finish(finalPrefix, moov);
      return {
        streamed: true,
        hardware: probe.hardware,
        gpuName: probe.gpuName,
        codec: probe.codec,
        totalFrames: sampleSizes.length,
        duration: dur,
        avgFps: Math.round(sampleSizes.length / elapsedTotal),
        bytes: cursor + moov.byteLength,
        result: res
      };
    } else {
      memChunks[0] = finalPrefix;
      memChunks.push(moov);
      const blob = new Blob(memChunks, { type: 'video/mp4' });
      return {
        streamed: false,
        hardware: probe.hardware,
        gpuName: probe.gpuName,
        codec: probe.codec,
        totalFrames: sampleSizes.length,
        duration: dur,
        avgFps: Math.round(sampleSizes.length / elapsedTotal),
        bytes: blob.size,
        blob
      };
    }
  }

  global.KLGpuEncoder = {
    detectGpuName,
    probeGpuSupport,
    buildMp4Prefix,
    buildMp4Moov,
    renderGpuMp4
  };
})(window);
