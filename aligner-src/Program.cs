using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Text.Json;

namespace YinsangcVocalAligner
{
    public sealed class AlignRequest
    {
        public string audioPath { get; set; }
        public string modelsDir { get; set; }
        public bool useVocalSep { get; set; } = true;
        public List<AlignLineInput> lines { get; set; }
    }

    public sealed class AlignResponse
    {
        public bool ok { get; set; }
        public string error { get; set; }
        public string sepDevice { get; set; }
        public bool vocalSeparated { get; set; }
        public long sepMs { get; set; }
        public long ctcMs { get; set; }
        public long totalMs { get; set; }
        public int ctcAlignedCount { get; set; }
        public List<AlignLineOutput> lines { get; set; }
    }

    internal static class Program
    {
        private static void EmitProgress(int pct, string msg)
        {
            var payload = JsonSerializer.Serialize(new { pct, msg });
            Console.Error.WriteLine("PROGRESS:" + payload);
            Console.Error.Flush();
        }

        private static int Main(string[] args)
        {
            Console.OutputEncoding = Encoding.UTF8;
            try
            {
                string inputPath = null;
                string outputPath = null;
                bool selfTest = false;

                for (int i = 0; i < args.Length; i++)
                {
                    if (args[i] == "--self-test") selfTest = true;
                    else if (args[i] == "--input" && i + 1 < args.Length) inputPath = args[++i];
                    else if (args[i] == "--output" && i + 1 < args.Length) outputPath = args[++i];
                }

                if (selfTest)
                {
                    double err = MdxVocalSeparator.RunStftSelfTest();
                    Console.WriteLine($"STFT_7680_MAX_ERR={err:E4}");
                    return err < 1e-5 ? 0 : 1;
                }

                if (string.IsNullOrWhiteSpace(inputPath) || !File.Exists(inputPath))
                {
                    Console.Error.WriteLine("Usage: YinsangcVocalAligner --input <req.json> --output <res.json>");
                    return 2;
                }

                var swTotal = Stopwatch.StartNew();
                var req = JsonSerializer.Deserialize<AlignRequest>(File.ReadAllText(inputPath, Encoding.UTF8));
                if (req == null || string.IsNullOrWhiteSpace(req.audioPath) || req.lines == null)
                    throw new InvalidOperationException("Invalid align request JSON");

                string modelsDir = !string.IsNullOrWhiteSpace(req.modelsDir)
                    ? req.modelsDir
                    : Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, ".."));

                string kimPath = Path.Combine(modelsDir, "Kim_Vocal_2.onnx");
                string svModelPath = Path.Combine(modelsDir, "sensevoice", "model.int8.onnx");
                string svTokensPath = Path.Combine(modelsDir, "sensevoice", "tokens.txt");

                if (!File.Exists(svModelPath) || !File.Exists(svTokensPath))
                    throw new FileNotFoundException($"SenseVoiceSmall ONNX model missing in {Path.Combine(modelsDir, "sensevoice")}");

                EmitProgress(3, "🎵 正在解码原曲音频...");
                var stereo = AudioLoader.LoadStereo(req.audioPath, 44100);

                // Find active lyric window so we don't waste GPU separating silent intro/outro!
                double minT = stereo.DurationSec, maxT = 0;
                foreach (var L in req.lines)
                {
                    if (L.words == null || L.words.Count == 0) continue;
                    if (L.t < minT) minT = L.t;
                    if (L.end > maxT) maxT = L.end;
                }
                if (maxT <= minT) { minT = 0; maxT = stereo.DurationSec; }

                float[] vocalL = stereo.Left;
                float[] vocalR = stereo.Right;
                string sepDevice = "Skipped";
                bool vocalSepUsed = false;
                long sepMs = 0;

                if (req.useVocalSep && File.Exists(kimPath))
                {
                    var swSep = Stopwatch.StartNew();
                    using (var sep = new MdxVocalSeparator(kimPath))
                    {
                        sepDevice = sep.ExecutionDevice;
                        var separated = sep.SeparateVocals(stereo.Left, stereo.Right, stereo.SampleRate, minT, maxT, EmitProgress);
                        vocalL = separated.vocalL;
                        vocalR = separated.vocalR;
                        vocalSepUsed = true;
                    }
                    swSep.Stop();
                    sepMs = swSep.ElapsedMilliseconds;
                }

                EmitProgress(60, "🔊 正在重采样纯净人声至 16kHz...");
                float[] pcm16k = AudioLoader.DownmixAndResampleTo16k(vocalL, vocalR, stereo.SampleRate);
                float[] env100Hz = AudioLoader.ComputeEnvelope100Hz(pcm16k);

                var swCtc = Stopwatch.StartNew();
                List<AlignLineOutput> alignedLines;
                using (var aligner = new SenseVoiceCtcAligner(svModelPath, svTokensPath))
                {
                    alignedLines = aligner.AlignAllLines(pcm16k, env100Hz, req.lines, EmitProgress);
                }
                swCtc.Stop();
                swTotal.Stop();

                int okCount = 0;
                foreach (var a in alignedLines) if (a.ctcAligned) okCount++;

                var resp = new AlignResponse
                {
                    ok = true,
                    sepDevice = sepDevice,
                    vocalSeparated = vocalSepUsed,
                    sepMs = sepMs,
                    ctcMs = swCtc.ElapsedMilliseconds,
                    totalMs = swTotal.ElapsedMilliseconds,
                    ctcAlignedCount = okCount,
                    lines = alignedLines
                };

                string json = JsonSerializer.Serialize(resp, new JsonSerializerOptions { WriteIndented = false });
                if (!string.IsNullOrWhiteSpace(outputPath))
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(outputPath)));
                    File.WriteAllText(outputPath, json, new UTF8Encoding(false));
                }
                else
                {
                    Console.WriteLine(json);
                }
                EmitProgress(100, $"✅ 本地 AI 逐词精对完成！（{okCount}/{alignedLines.Count} 句 · 耗时 {(swTotal.ElapsedMilliseconds / 1000.0):F1}s）");
                return 0;
            }
            catch (Exception ex)
            {
                var errResp = new AlignResponse { ok = false, error = ex.Message };
                Console.Error.WriteLine("ERROR:" + ex);
                for (int i = 0; i < args.Length - 1; i++)
                {
                    if (args[i] == "--output")
                    {
                        try { File.WriteAllText(args[i + 1], JsonSerializer.Serialize(errResp), new UTF8Encoding(false)); } catch { }
                    }
                }
                return 1;
            }
        }
    }
}
