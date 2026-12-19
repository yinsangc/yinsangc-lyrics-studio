using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.ML.OnnxRuntime;
using Microsoft.ML.OnnxRuntime.Tensors;

namespace YinsangcVocalAligner
{
    public sealed class AlignLineInput
    {
        public int id { get; set; }
        public double t { get; set; }
        public double end { get; set; }
        public string text { get; set; }
        public List<string> words { get; set; }
    }

    public sealed class AlignLineOutput
    {
        public int id { get; set; }
        public double t { get; set; }
        public double end { get; set; }
        public double vocalEnd { get; set; }
        public List<double> wordTimes { get; set; }
        public List<double> wordEnds { get; set; }
        public double confidence { get; set; }
        public bool ctcAligned { get; set; }
    }

    /// <summary>
    /// True Known-Lyrics CTC Viterbi Forced Aligner powered by SenseVoiceSmall INT8 ONNX (25,055 multilingual tokens:
    /// Chinese / English / Japanese / Korean / Cantonese) + 10ms Clean-Acapella Onset Micro-Refinement!
    /// Never modifies or drops user lyric words — strictly aligns every user LRC word to its exact sung moment!
    /// </summary>
    public sealed class SenseVoiceCtcAligner : IDisposable
    {
        private readonly InferenceSession _session;
        private readonly KaldiFbankFrontend _fbank = new KaldiFbankFrontend();
        private readonly Dictionary<string, int> _tokenToId = new Dictionary<string, int>(StringComparer.Ordinal);
        private readonly string[] _idToToken;

        private readonly int _lfrM = 7;
        private readonly int _lfrN = 6;
        private readonly bool _normalizeSamples = false;
        private readonly int _blankId = 0;
        private readonly int _langAuto = 0;
        private readonly int _langZh = 3;
        private readonly int _langEn = 4;
        private readonly int _langJa = 11;
        private readonly int _langKo = 12;
        private readonly int _withoutItn = 15;
        private readonly float[] _negMean;
        private readonly float[] _invStddev;
        private readonly int _vocabSize;
        private readonly string[] _inputNames;

        private static readonly Regex CjkRegex = new Regex(@"[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]", RegexOptions.Compiled);

        public SenseVoiceCtcAligner(string modelOnnxPath, string tokensTxtPath)
        {
            var opts = new SessionOptions();
            opts.GraphOptimizationLevel = GraphOptimizationLevel.ORT_ENABLE_ALL;
            opts.IntraOpNumThreads = Math.Max(2, Environment.ProcessorCount / 2);
            _session = new InferenceSession(modelOnnxPath, opts);

            var meta = _session.ModelMetadata.CustomMetadataMap;
            _lfrM = ReadMetaInt(meta, "lfr_window_size", 7);
            _lfrN = ReadMetaInt(meta, "lfr_window_shift", 6);
            _normalizeSamples = ReadMetaInt(meta, "normalize_samples", 0) != 0;
            _blankId = ReadMetaInt(meta, "blank_id", 0);
            _langAuto = ReadMetaInt(meta, "lang_auto", 0);
            _langZh = ReadMetaInt(meta, "lang_zh", 3);
            _langEn = ReadMetaInt(meta, "lang_en", 4);
            _langJa = ReadMetaInt(meta, "lang_ja", 11);
            _langKo = ReadMetaInt(meta, "lang_ko", 12);
            _withoutItn = ReadMetaInt(meta, "without_itn", 15);
            _negMean = ReadMetaFloatVec(meta, "neg_mean");
            _invStddev = ReadMetaFloatVec(meta, "inv_stddev");

            _inputNames = _session.InputMetadata.Keys.ToArray();

            // Load tokens.txt ("<sym> <id>" per line)
            var lines = File.ReadAllLines(tokensTxtPath, Encoding.UTF8);
            int maxId = 0;
            var pairs = new List<(string sym, int id)>(lines.Length);
            foreach (var raw in lines)
            {
                if (string.IsNullOrWhiteSpace(raw)) continue;
                int sp = raw.LastIndexOf(' ');
                if (sp <= 0) continue;
                string sym = raw.Substring(0, sp);
                if (int.TryParse(raw.Substring(sp + 1).Trim(), out int id))
                {
                    pairs.Add((sym, id));
                    if (id > maxId) maxId = id;
                }
            }
            _vocabSize = Math.Max(maxId + 1, ReadMetaInt(meta, "vocab_size", maxId + 1));
            _idToToken = new string[_vocabSize];
            foreach (var (sym, id) in pairs)
            {
                if (id >= 0 && id < _vocabSize)
                {
                    _idToToken[id] = sym;
                    if (!_tokenToId.ContainsKey(sym)) _tokenToId[sym] = id;
                }
            }
        }

        private static int ReadMetaInt(IReadOnlyDictionary<string, string> meta, string key, int defVal)
        {
            if (meta != null && meta.TryGetValue(key, out string v) && int.TryParse(v.Trim(), out int parsed))
                return parsed;
            return defVal;
        }

        private static float[] ReadMetaFloatVec(IReadOnlyDictionary<string, string> meta, string key)
        {
            if (meta == null || !meta.TryGetValue(key, out string raw) || string.IsNullOrWhiteSpace(raw))
                return null;
            var parts = raw.Split(new[] { ',', ' ', '[', ']', '\t', '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
            float[] arr = new float[parts.Length];
            for (int i = 0; i < parts.Length; i++)
            {
                float.TryParse(parts[i], NumberStyles.Float, CultureInfo.InvariantCulture, out arr[i]);
            }
            return arr;
        }

        private int DetectLanguageId(string text)
        {
            if (string.IsNullOrWhiteSpace(text)) return _langAuto;
            int zh = 0, en = 0, ja = 0, ko = 0;
            foreach (char ch in text)
            {
                if (ch >= '\u4e00' && ch <= '\u9fff') zh++;
                else if ((ch >= '\u3040' && ch <= '\u30ff')) ja++;
                else if (ch >= '\uac00' && ch <= '\ud7af') ko++;
                else if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) en++;
            }
            if (ja > 0 && ja >= zh / 2) return _langJa;
            if (ko > 0 && ko >= zh) return _langKo;
            if (zh > 0 && zh >= en / 3) return _langZh;
            if (en > 0) return _langEn;
            return _langAuto;
        }

        /// <summary>
        /// Greedy longest-match SentencePiece tokenizer directly against SenseVoice's 25,055-entry tokens.txt!
        /// Returns token IDs for one lyric word.
        /// </summary>
        private List<int> TokenizeWord(string word)
        {
            var ids = new List<int>();
            if (string.IsNullOrWhiteSpace(word)) return ids;

            // Strip outer punctuation but keep internal apostrophes/hyphens for English words
            string clean = Regex.Replace(word.Trim(), @"^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$", "");
            if (string.IsNullOrEmpty(clean)) return ids;

            // Split hyphenated melismas like "view-oh" into sub-pieces so both pieces tokenize cleanly
            string[] subPieces = clean.Split(new[] { '-', '—', '–' }, StringSplitOptions.RemoveEmptyEntries);
            foreach (var rawPiece in subPieces)
            {
                if (CjkRegex.IsMatch(rawPiece))
                {
                    // CJK: try longest match (1-2 chars), falling back to single char
                    int p = 0;
                    while (p < rawPiece.Length)
                    {
                        bool matched = false;
                        int maxLen = Math.Min(4, rawPiece.Length - p);
                        for (int len = maxLen; len >= 1; len--)
                        {
                            string sub = rawPiece.Substring(p, len);
                            if (_tokenToId.TryGetValue(sub, out int tid) && tid != _blankId)
                            {
                                ids.Add(tid);
                                p += len;
                                matched = true;
                                break;
                            }
                            string subLow = sub.ToLowerInvariant();
                            if (subLow != sub && _tokenToId.TryGetValue(subLow, out int tid2) && tid2 != _blankId)
                            {
                                ids.Add(tid2);
                                p += len;
                                matched = true;
                                break;
                            }
                        }
                        if (!matched) p++;
                    }
                }
                else
                {
                    // English / Latin SentencePiece: prepend '▁' (U+2581) on first subword!
                    string lower = rawPiece.ToLowerInvariant().Replace("'", "");
                    string withApos = rawPiece.ToLowerInvariant();
                    if (!GreedySpMatch("▁" + withApos, ids))
                    {
                        GreedySpMatch("▁" + lower, ids);
                    }
                }
            }
            return ids;
        }

        private bool GreedySpMatch(string spStr, List<int> outIds)
        {
            var local = new List<int>();
            int pos = 0;
            while (pos < spStr.Length)
            {
                bool found = false;
                int maxLen = Math.Min(16, spStr.Length - pos);
                for (int len = maxLen; len >= 1; len--)
                {
                    string sub = spStr.Substring(pos, len);
                    if (_tokenToId.TryGetValue(sub, out int tid) && tid != _blankId)
                    {
                        local.Add(tid);
                        pos += len;
                        found = true;
                        break;
                    }
                    // Also try capitalized variant at word start (SenseVoice stores some English tokens capitalized/lowercase)
                    if (pos == 0 && len >= 2 && sub[0] == '▁')
                    {
                        string cap = "▁" + char.ToUpperInvariant(sub[1]) + sub.Substring(2);
                        if (_tokenToId.TryGetValue(cap, out int tidC) && tidC != _blankId)
                        {
                            local.Add(tidC);
                            pos += len;
                            found = true;
                            break;
                        }
                    }
                }
                if (!found)
                {
                    // Skip unmatchable char (like '▁' if bare piece matches without it)
                    pos++;
                }
            }
            if (local.Count > 0)
            {
                outIds.AddRange(local);
                return true;
            }
            return false;
        }

        /// <summary>
        /// Runs SenseVoiceSmall forward pass on 16kHz slice [winStartSec, winEndSec] and returns
        /// frame-wise log-probabilities ONLY for the unique required token IDs (+ blank) to keep memory tiny & blazing fast!
        /// </summary>
        private (float[,] logProbs, int numFrames, Dictionary<int, int> tokenColMap, string greedyPreview) RunAcousticWindow(
            float[] pcm16k, double winStartSec, double winEndSec, int langId, HashSet<int> neededTokens)
        {
            int startIdx = Math.Max(0, (int)Math.Floor(winStartSec * KaldiFbankFrontend.SampleRate));
            int endIdx = Math.Min(pcm16k.Length, (int)Math.Ceiling(winEndSec * KaldiFbankFrontend.SampleRate));
            int len = endIdx - startIdx;
            if (len < KaldiFbankFrontend.FrameLength * 2) return (null, 0, null, "");

            var (fb, fbFrames) = _fbank.ComputeFbank(pcm16k, startIdx, len, _normalizeSamples);
            if (fbFrames < 2) return (null, 0, null, "");

            var (lfr, lfrFrames) = KaldiFbankFrontend.ApplyLfrAndCmvn(
                fb, fbFrames, KaldiFbankFrontend.NumMelBins,
                _lfrM, _lfrN, _negMean, _invStddev);
            if (lfrFrames < 1) return (null, 0, null, "");

            int featDim = KaldiFbankFrontend.NumMelBins * _lfrM;
            var xTensor = new DenseTensor<float>(lfr, new[] { 1, lfrFrames, featDim });
            var lenTensor = new DenseTensor<int>(new[] { lfrFrames }, new[] { 1 });
            var langTensor = new DenseTensor<int>(new[] { langId }, new[] { 1 });
            var normTensor = new DenseTensor<int>(new[] { _withoutItn }, new[] { 1 });

            var inputs = new List<NamedOnnxValue>
            {
                NamedOnnxValue.CreateFromTensor(_inputNames[0], xTensor),
                NamedOnnxValue.CreateFromTensor(_inputNames[1], lenTensor),
                NamedOnnxValue.CreateFromTensor(_inputNames[2], langTensor),
                NamedOnnxValue.CreateFromTensor(_inputNames[3], normTensor)
            };

            using var results = _session.Run(inputs);
            var logitsTensor = results[0].AsTensor<float>();
            int totalOutFrames = logitsTensor.Dimensions[1];
            int vocab = logitsTensor.Dimensions[2];

            // Skip the 4 SenseVoice control prefix tokens (language, emotion, event, itn)!
            const int prefixSkip = 4;
            int acFrames = Math.Max(0, totalOutFrames - prefixSkip);
            if (acFrames < 1) return (null, 0, null, "");

            // Build compact column map: col 0 = blank, cols 1..K = unique target tokens
            var colMap = new Dictionary<int, int> { [_blankId] = 0 };
            var colTokens = new List<int> { _blankId };
            foreach (int tid in neededTokens)
            {
                if (tid >= 0 && tid < vocab && !colMap.ContainsKey(tid))
                {
                    colMap[tid] = colTokens.Count;
                    colTokens.Add(tid);
                }
            }

            float[,] compactLogProbs = new float[acFrames, colTokens.Count];
            var greedySb = new StringBuilder();
            int prevBest = -1;

            float[] rawBuf = logitsTensor is DenseTensor<float> dt ? dt.Buffer.ToArray() : null;

            for (int t = 0; t < acFrames; t++)
            {
                int rowOff = (t + prefixSkip) * vocab;
                // Compute max & log-sum-exp for exact log-softmax
                float maxV = float.NegativeInfinity;
                int bestId = 0;
                if (rawBuf != null)
                {
                    for (int v = 0; v < vocab; v++)
                    {
                        float val = rawBuf[rowOff + v];
                        if (val > maxV) { maxV = val; bestId = v; }
                    }
                    double sumExp = 0;
                    for (int v = 0; v < vocab; v++) sumExp += Math.Exp(rawBuf[rowOff + v] - maxV);
                    float logZ = (float)(maxV + Math.Log(Math.Max(1e-30, sumExp)));
                    for (int c = 0; c < colTokens.Count; c++)
                    {
                        compactLogProbs[t, c] = rawBuf[rowOff + colTokens[c]] - logZ;
                    }
                }
                else
                {
                    for (int v = 0; v < vocab; v++)
                    {
                        float val = logitsTensor[0, t + prefixSkip, v];
                        if (val > maxV) { maxV = val; bestId = v; }
                    }
                    double sumExp = 0;
                    for (int v = 0; v < vocab; v++) sumExp += Math.Exp(logitsTensor[0, t + prefixSkip, v] - maxV);
                    float logZ = (float)(maxV + Math.Log(Math.Max(1e-30, sumExp)));
                    for (int c = 0; c < colTokens.Count; c++)
                    {
                        compactLogProbs[t, c] = logitsTensor[0, t + prefixSkip, colTokens[c]] - logZ;
                    }
                }

                if (bestId != _blankId && bestId != prevBest && bestId < _idToToken.Length && _idToToken[bestId] != null)
                {
                    greedySb.Append(_idToToken[bestId]);
                }
                prevBest = bestId;
            }

            return (compactLogProbs, acFrames, colMap, greedySb.ToString());
        }

        /// <summary>
        /// Aligns EVERY lyric line's words strictly inside its acoustic window using SenseVoice CTC Viterbi
        /// + 10ms Clean-Acapella onset micro-refinement!
        /// </summary>
        public List<AlignLineOutput> AlignAllLines(
            float[] pcm16k, float[] cleanVocalEnv100Hz, List<AlignLineInput> lines,
            Action<int, string> onProgress = null)
        {
            var results = new List<AlignLineOutput>(lines.Count);
            double frameSec = 0.010 * _lfrN; // 0.060s per LFR frame

            // Estimate global clean-acapella noise floor & peak for 10ms onset refinement
            float[] envSample = new float[Math.Min(4000, cleanVocalEnv100Hz.Length)];
            int step = Math.Max(1, cleanVocalEnv100Hz.Length / Math.Max(1, envSample.Length));
            for (int i = 0; i < envSample.Length; i++) envSample[i] = cleanVocalEnv100Hz[Math.Min(cleanVocalEnv100Hz.Length - 1, i * step)];
            Array.Sort(envSample);
            float globalPeak = Math.Max(1e-4f, envSample[(int)(envSample.Length * 0.96)]);

            for (int li = 0; li < lines.Count; li++)
            {
                var L = lines[li];
                if (li % 3 == 0 || li == lines.Count - 1)
                {
                    onProgress?.Invoke(62 + (int)(36.0 * (li + 1) / Math.Max(1, lines.Count)),
                        $"🎯 CTC 神经网络逐词强对齐 ({li + 1}/{lines.Count})...");
                }

                var words = L.words ?? new List<string>();
                if (words.Count == 0)
                {
                    results.Add(new AlignLineOutput
                    {
                        id = L.id, t = L.t, end = L.end, vocalEnd = L.end,
                        wordTimes = new List<double>(), wordEnds = new List<double>(),
                        confidence = 0, ctcAligned = false
                    });
                    continue;
                }

                // Tokenize each word -> record which word owns each token
                var flatTokens = new List<int>();
                var tokenWordIdx = new List<int>();
                var wordFirstTok = new int[words.Count];
                var wordLastTok = new int[words.Count];
                for (int wi = 0; wi < words.Count; wi++)
                {
                    wordFirstTok[wi] = -1;
                    wordLastTok[wi] = -1;
                    var wToks = TokenizeWord(words[wi]);
                    if (wToks.Count > 0)
                    {
                        wordFirstTok[wi] = flatTokens.Count;
                        foreach (int tid in wToks)
                        {
                            flatTokens.Add(tid);
                            tokenWordIdx.Add(wi);
                        }
                        wordLastTok[wi] = flatTokens.Count - 1;
                    }
                }

                // Give small acoustic context around [L.t, L.end] so edge syllables never clip
                double padPre = Math.Min(0.18, L.t);
                double padPost = 0.25;
                double winStart = Math.Max(0.0, L.t - padPre);
                double winEnd = Math.Min((double)pcm16k.Length / KaldiFbankFrontend.SampleRate, L.end + padPost);

                var needed = new HashSet<int>(flatTokens);
                int langId = DetectLanguageId(L.text);

                var (logProbs, T, colMap, _) = flatTokens.Count > 0
                    ? RunAcousticWindow(pcm16k, winStart, winEnd, langId, needed)
                    : (null, 0, null, "");

                // Check feasibility: CTC needs at least enough frames to emit all tokens (+ blanks between repeats)
                int minNeededFrames = flatTokens.Count;
                for (int k = 1; k < flatTokens.Count; k++)
                    if (flatTokens[k] == flatTokens[k - 1]) minNeededFrames++;

                if (logProbs == null || T < Math.Max(2, minNeededFrames) || flatTokens.Count == 0)
                {
                    // Graceful clean-acapella proportional fallback (zero crashes, zero dropped words!)
                    results.Add(BuildCleanAcapellaFallback(L, cleanVocalEnv100Hz, globalPeak));
                    continue;
                }

                // Build CTC expanded sequence: S = [blank, tok_0, blank, tok_1, ..., tok_{M-1}, blank]
                int M = flatTokens.Count;
                int S = 2 * M + 1;
                int[] stateCol = new int[S];
                int[] stateTok = new int[S];
                for (int s = 0; s < S; s++)
                {
                    if ((s & 1) == 0) { stateTok[s] = _blankId; stateCol[s] = 0; }
                    else
                    {
                        int tok = flatTokens[s >> 1];
                        stateTok[s] = tok;
                        stateCol[s] = colMap.TryGetValue(tok, out int c) ? c : 0;
                    }
                }

                // Exact CTC Viterbi Forced Alignment DP
                const float NegInf = -1e20f;
                float[,] dp = new float[T, S];
                int[,] back = new int[T, S];
                for (int t = 0; t < T; t++)
                    for (int s = 0; s < S; s++) { dp[t, s] = NegInf; back[t, s] = -1; }

                // Allow starting at blank (0) or first token (1)
                dp[0, 0] = logProbs[0, stateCol[0]];
                if (S > 1) dp[0, 1] = logProbs[0, stateCol[1]];

                // Gentle time prior prevents token 0 from jumping to padPre or last token from jumping into padPost
                int lineStartFrame = Math.Max(0, (int)Math.Round((L.t - winStart) / frameSec));
                int lineEndFrame = Math.Min(T - 1, (int)Math.Round((L.end - winStart) / frameSec));

                for (int t = 1; t < T; t++)
                {
                    // Soft penalty for emitting non-blank tokens outside [L.t - 0.06, L.end]
                    float outOfLinePen = (t < Math.Max(0, lineStartFrame - 1) || t > lineEndFrame) ? -2.8f : 0f;

                    for (int s = 0; s < S; s++)
                    {
                        float emit = logProbs[t, stateCol[s]] + (((s & 1) == 1) ? outOfLinePen : 0f);
                        float bestPrev = dp[t - 1, s];
                        int bestIdx = s;

                        if (s > 0 && dp[t - 1, s - 1] > bestPrev)
                        {
                            bestPrev = dp[t - 1, s - 1];
                            bestIdx = s - 1;
                        }
                        if (s > 1 && (s & 1) == 1 && stateTok[s] != stateTok[s - 2] && dp[t - 1, s - 2] > bestPrev)
                        {
                            bestPrev = dp[t - 1, s - 2];
                            bestIdx = s - 2;
                        }

                        if (bestPrev > NegInf * 0.5f)
                        {
                            dp[t, s] = bestPrev + emit;
                            back[t, s] = bestIdx;
                        }
                    }
                }

                // Best terminal state: final blank (S-1) or final token (S-2)
                int endState = (S >= 2 && dp[T - 1, S - 2] > dp[T - 1, S - 1]) ? (S - 2) : (S - 1);
                if (dp[T - 1, endState] <= NegInf * 0.5f)
                {
                    results.Add(BuildCleanAcapellaFallback(L, cleanVocalEnv100Hz, globalPeak));
                    continue;
                }

                // Backtrack exact frame span [startFrame, endFrame] for every CTC token 0..M-1!
                int[] tokStartF = new int[M];
                int[] tokEndF = new int[M];
                for (int k = 0; k < M; k++) { tokStartF[k] = T; tokEndF[k] = -1; }

                int curS = endState;
                double sumTokLogP = 0;
                int tokFrameCount = 0;
                for (int t = T - 1; t >= 0; t--)
                {
                    if ((curS & 1) == 1)
                    {
                        int ti = curS >> 1;
                        if (t < tokStartF[ti]) tokStartF[ti] = t;
                        if (t > tokEndF[ti]) tokEndF[ti] = t;
                        sumTokLogP += logProbs[t, stateCol[curS]];
                        tokFrameCount++;
                    }
                    curS = back[t, curS];
                    if (curS < 0) break;
                }

                // Map token frame spans -> per-word timestamps + 10ms clean-acapella onset micro-refinement!
                double[] wStarts = new double[words.Count];
                double[] wEnds = new double[words.Count];
                bool[] hasWord = new bool[words.Count];

                for (int wi = 0; wi < words.Count; wi++)
                {
                    int fTok = wordFirstTok[wi], lTok = wordLastTok[wi];
                    if (fTok >= 0 && lTok >= fTok && tokStartF[fTok] < T && tokEndF[lTok] >= 0)
                    {
                        double rawStart = winStart + tokStartF[fTok] * frameSec;
                        double rawEnd = winStart + (tokEndF[lTok] + 1) * frameSec;

                        // Micro-snap rawStart within [-45ms, +25ms] onto crisp 10ms clean-acapella onset!
                        double refinedStart = RefineOnsetCleanAcapella(cleanVocalEnv100Hz, rawStart, globalPeak, wi == 0);
                        wStarts[wi] = Math.Max(L.t, Math.Min(L.end - 0.08, refinedStart));
                        wEnds[wi] = Math.Max(wStarts[wi] + 0.06, Math.Min(L.end, rawEnd));
                        hasWord[wi] = true;
                    }
                }

                // Interpolate any rare punctuation-only / OOV words cleanly between neighbors
                for (int wi = 0; wi < words.Count; wi++)
                {
                    if (hasWord[wi]) continue;
                    double prevT = wi > 0 ? wStarts[wi - 1] : L.t;
                    int nextWi = wi + 1;
                    while (nextWi < words.Count && !hasWord[nextWi]) nextWi++;
                    double nextT = nextWi < words.Count ? wStarts[nextWi] : Math.Min(L.end - 0.08, prevT + 0.35);
                    wStarts[wi] = prevT + (nextT - prevT) * (1.0 / Math.Max(2, nextWi - wi + 1));
                    wEnds[wi] = Math.Min(L.end, wStarts[wi] + 0.18);
                }

                // Keep word 0 anchored strictly to L.t per user preference (exact LRC start!)
                // while preserving exact neural CTC relative timings for every single subsequent word!
                wStarts[0] = L.t;
                for (int wi = 1; wi < words.Count; wi++)
                {
                    wStarts[wi] = Math.Max(wStarts[wi - 1] + 0.045, Math.Min(L.end - 0.06, wStarts[wi]));
                    if (wEnds[wi - 1] > wStarts[wi]) wEnds[wi - 1] = wStarts[wi];
                }

                // True vocal end from last CTC token + clean-acapella sustain tail (catches long held notes like "hoooome"!)
                double ctcLastEnd = wEnds[words.Count - 1];
                double acapellaTailEnd = DetectCleanAcapellaSustainEnd(cleanVocalEnv100Hz, ctcLastEnd, L.end, globalPeak);
                double vocalEnd = Math.Max(ctcLastEnd, Math.Min(L.end, acapellaTailEnd));
                wEnds[words.Count - 1] = vocalEnd;

                double meanLogP = tokFrameCount > 0 ? (sumTokLogP / tokFrameCount) : -8.0;
                double conf = Math.Max(0.05, Math.Min(1.0, Math.Exp(meanLogP * 0.35)));

                results.Add(new AlignLineOutput
                {
                    id = L.id,
                    t = Math.Round(L.t, 3),
                    end = Math.Round(L.end, 3),
                    vocalEnd = Math.Round(vocalEnd, 3),
                    wordTimes = wStarts.Select(x => Math.Round(x, 3)).ToList(),
                    wordEnds = wEnds.Select(x => Math.Round(x, 3)).ToList(),
                    confidence = Math.Round(conf, 3),
                    ctcAligned = true
                });
            }

            return results;
        }

        private static double RefineOnsetCleanAcapella(float[] env100Hz, double ctcSec, float globalPeak, bool isFirstWord)
        {
            if (isFirstWord || env100Hz == null || env100Hz.Length < 10) return ctcSec;
            int hCenter = (int)Math.Round(ctcSec * 100.0);
            int hLo = Math.Max(1, hCenter - 5); // -50ms
            int hHi = Math.Min(env100Hz.Length - 2, hCenter + 3); // +30ms
            if (hHi <= hLo) return ctcSec;

            double bestFlux = 0;
            int bestH = hCenter;
            float minSig = globalPeak * 0.04f;
            for (int h = hLo; h <= hHi; h++)
            {
                if (env100Hz[h] < minSig && env100Hz[h + 1] < minSig) continue;
                double prev = Math.Log(1.0 + 40.0 * env100Hz[h - 1] / globalPeak);
                double cur = Math.Log(1.0 + 40.0 * env100Hz[h] / globalPeak);
                double flux = cur - prev;
                if (flux > bestFlux)
                {
                    bestFlux = flux;
                    bestH = h;
                }
            }
            return bestFlux > 0.14 ? (bestH / 100.0) : ctcSec;
        }

        private static double DetectCleanAcapellaSustainEnd(float[] env100Hz, double afterSec, double lineEndSec, float globalPeak)
        {
            if (env100Hz == null || env100Hz.Length < 10 || lineEndSec <= afterSec + 0.08) return afterSec;
            int h0 = Math.Max(0, Math.Min(env100Hz.Length - 1, (int)Math.Floor(afterSec * 100.0)));
            int h1 = Math.Max(h0, Math.Min(env100Hz.Length - 1, (int)Math.Floor((lineEndSec - 0.06) * 100.0)));
            // On clean separated acapella, real held vocals stay well above 8% of global peak while silence is ~0-2%!
            float sustainThresh = globalPeak * 0.075f;
            int silentRun = 0;
            int lastVocalH = h0;
            for (int h = h0; h <= h1; h++)
            {
                if (env100Hz[h] >= sustainThresh)
                {
                    lastVocalH = h;
                    silentRun = 0;
                }
                else
                {
                    silentRun++;
                    // Stop extending once clean acapella has been genuinely silent for 350ms
                    if (silentRun >= 35) break;
                }
            }
            return Math.Min(lineEndSec, (lastVocalH / 100.0) + 0.08);
        }

        private static AlignLineOutput BuildCleanAcapellaFallback(AlignLineInput L, float[] env100Hz, float globalPeak)
        {
            int n = L.words.Count;
            double dur = Math.Max(0.25, L.end - L.t);
            double span = Math.Min(dur * 0.85, Math.Max(0.4, n * 0.42));
            var wt = new List<double>(n);
            var we = new List<double>(n);
            for (int i = 0; i < n; i++)
            {
                double ts = L.t + (span * i) / Math.Max(1, n);
                double te = (i + 1 < n) ? (L.t + (span * (i + 1)) / Math.Max(1, n)) : Math.Min(L.end, L.t + span + 0.25);
                wt.Add(Math.Round(ts, 3));
                we.Add(Math.Round(te, 3));
            }
            return new AlignLineOutput
            {
                id = L.id, t = Math.Round(L.t, 3), end = Math.Round(L.end, 3),
                vocalEnd = Math.Round(Math.Min(L.end, L.t + span + 0.25), 3),
                wordTimes = wt, wordEnds = we, confidence = 0.25, ctcAligned = false
            };
        }

        public void Dispose()
        {
            _session?.Dispose();
        }
    }
}
