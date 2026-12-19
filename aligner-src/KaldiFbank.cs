using System;

namespace YinsangcVocalAligner
{
    /// <summary>
    /// Exact Kaldi-compatible 80-bin Log-Mel Filterbank + LFR(7, 6) + CMVN frontend
    /// bit-matched to sherpa-onnx OfflineSenseVoiceModel (sr=16000, hamming, preemph=0.97, snip_edges=true).
    /// </summary>
    public sealed class KaldiFbankFrontend
    {
        public const int SampleRate = 16000;
        public const int FrameLength = 400; // 25ms
        public const int FrameShift = 160;  // 10ms
        public const int FftSize = 512;
        public const int NumMelBins = 80;
        private const float PreEmphasis = 0.97f;

        private readonly double[] _hamming = new double[FrameLength];
        private readonly double[][] _melFilters = new double[NumMelBins][];
        private readonly int[] _melStart = new int[NumMelBins];
        private readonly int[] _bitRev = new int[FftSize];
        private readonly double[] _twRe = new double[FftSize];
        private readonly double[] _twIm = new double[FftSize];

        public KaldiFbankFrontend()
        {
            // Kaldi Hamming window: 0.54 - 0.46 * cos(2*pi*n / (N - 1))
            for (int i = 0; i < FrameLength; i++)
            {
                _hamming[i] = 0.54 - 0.46 * Math.Cos(2.0 * Math.PI * i / (FrameLength - 1));
            }

            // 512-pt Radix-2 FFT tables
            int bits = 9;
            for (int i = 0; i < FftSize; i++)
            {
                int rev = 0, v = i;
                for (int b = 0; b < bits; b++) { rev = (rev << 1) | (v & 1); v >>= 1; }
                _bitRev[i] = rev;
            }
            for (int len = 2; len <= FftSize; len <<= 1)
            {
                int half = len >> 1;
                double ang = -2.0 * Math.PI / len;
                for (int j = 0; j < half; j++)
                {
                    _twRe[half + j] = Math.Cos(ang * j);
                    _twIm[half + j] = Math.Sin(ang * j);
                }
            }

            // Kaldi Mel filterbank: mel(f) = 1127 * ln(1 + f / 700), low=20Hz, high=8000Hz
            double melLow = 1127.0 * Math.Log(1.0 + 20.0 / 700.0);
            double melHigh = 1127.0 * Math.Log(1.0 + 8000.0 / 700.0);
            double melDelta = (melHigh - melLow) / (NumMelBins + 1);
            int halfBins = FftSize / 2 + 1;
            double fftBinWidth = (double)SampleRate / FftSize;

            for (int m = 0; m < NumMelBins; m++)
            {
                double leftMel = melLow + m * melDelta;
                double centerMel = melLow + (m + 1) * melDelta;
                double rightMel = melLow + (m + 2) * melDelta;

                int first = -1, last = -1;
                double[] tmp = new double[halfBins];
                for (int k = 0; k < halfBins; k++)
                {
                    double freq = k * fftBinWidth;
                    double mel = 1127.0 * Math.Log(1.0 + freq / 700.0);
                    double up = (mel - leftMel) / (centerMel - leftMel);
                    double down = (rightMel - mel) / (rightMel - centerMel);
                    double val = Math.Max(0.0, Math.Min(up, down));
                    if (val > 0)
                    {
                        if (first < 0) first = k;
                        last = k;
                        tmp[k] = val;
                    }
                }
                if (first < 0) { _melStart[m] = 0; _melFilters[m] = Array.Empty<double>(); }
                else
                {
                    _melStart[m] = first;
                    double[] slice = new double[last - first + 1];
                    Array.Copy(tmp, first, slice, 0, slice.Length);
                    _melFilters[m] = slice;
                }
            }
        }

        private void Fft512(double[] re, double[] im)
        {
            for (int i = 0; i < FftSize; i++)
            {
                int j = _bitRev[i];
                if (i < j)
                {
                    double tr = re[i]; re[i] = re[j]; re[j] = tr;
                    double ti = im[i]; im[i] = im[j]; im[j] = ti;
                }
            }
            for (int len = 2; len <= FftSize; len <<= 1)
            {
                int half = len >> 1;
                for (int i = 0; i < FftSize; i += len)
                {
                    for (int j = 0; j < half; j++)
                    {
                        double wr = _twRe[half + j];
                        double wi = _twIm[half + j];
                        int u = i + j, v = u + half;
                        double vr = re[v] * wr - im[v] * wi;
                        double vi = re[v] * wi + im[v] * wr;
                        re[v] = re[u] - vr;
                        im[v] = im[u] - vi;
                        re[u] += vr;
                        im[u] += vi;
                    }
                }
            }
        }

        /// <summary>
        /// Computes 80-dim Kaldi log-mel features (numFrames x 80) for a 16kHz PCM slice [startIdx, startIdx+length).
        /// </summary>
        public (float[] feats, int numFrames) ComputeFbank(float[] pcm16k, int startIdx, int length, bool normalizeSamples)
        {
            if (length < FrameLength) return (Array.Empty<float>(), 0);
            int numFrames = 1 + (length - FrameLength) / FrameShift;
            float[] feats = new float[numFrames * NumMelBins];
            float scale = normalizeSamples ? 1.0f : 32768.0f;

            double[] re = new double[FftSize];
            double[] im = new double[FftSize];
            double[] power = new double[FftSize / 2 + 1];
            double[] winBuf = new double[FrameLength];

            for (int f = 0; f < numFrames; f++)
            {
                int off = startIdx + f * FrameShift;
                // 1) Extract & scale + remove DC offset
                double mean = 0;
                for (int i = 0; i < FrameLength; i++)
                {
                    double s = pcm16k[off + i] * scale;
                    winBuf[i] = s;
                    mean += s;
                }
                mean /= FrameLength;
                for (int i = 0; i < FrameLength; i++) winBuf[i] -= mean;

                // 2) Pre-emphasis (in-place backward, matching Kaldi ProcessWindow!)
                for (int i = FrameLength - 1; i > 0; i--)
                {
                    winBuf[i] -= PreEmphasis * winBuf[i - 1];
                }
                winBuf[0] -= PreEmphasis * winBuf[0];

                // 3) Hamming window + zero-pad to 512
                for (int i = 0; i < FrameLength; i++) { re[i] = winBuf[i] * _hamming[i]; im[i] = 0; }
                for (int i = FrameLength; i < FftSize; i++) { re[i] = 0; im[i] = 0; }

                Fft512(re, im);

                // 4) Power spectrum (Kaldi uses squared magnitude)
                int half = FftSize / 2;
                for (int k = 0; k <= half; k++)
                {
                    power[k] = re[k] * re[k] + im[k] * im[k];
                }

                // 5) Mel filterbank + natural log
                int rowOff = f * NumMelBins;
                for (int m = 0; m < NumMelBins; m++)
                {
                    int st = _melStart[m];
                    double[] flt = _melFilters[m];
                    double e = 0;
                    for (int k = 0; k < flt.Length; k++) e += power[st + k] * flt[k];
                    if (e < 1e-10) e = 1e-10;
                    feats[rowOff + m] = (float)Math.Log(e);
                }
            }

            return (feats, numFrames);
        }

        /// <summary>
        /// Exact sherpa-onnx ApplyLfr(m=7, n=6) + ApplyCMVN(neg_mean, inv_stddev).
        /// </summary>
        public static (float[] lfrFeats, int lfrFrames) ApplyLfrAndCmvn(
            float[] fbank, int inputFrames, int inputDim,
            int windowSize, int windowShift,
            float[] negMean, float[] invStddev)
        {
            if (inputFrames <= 0) return (Array.Empty<float>(), 0);
            int outputFrames = 1 + (inputFrames - 1) / windowShift;
            int outDim = inputDim * windowSize;
            float[] output = new float[outputFrames * outDim];
            int leftContext = (windowSize - 1) / 2;

            for (int i = 0; i < outputFrames; i++)
            {
                int centerFrame = i * windowShift;
                int leftPad = centerFrame < leftContext ? (leftContext - centerFrame) : 0;
                int firstIn = centerFrame < leftContext ? 0 : (centerFrame - leftContext);
                int maxOff = inputFrames - 1 - firstIn;
                int dstBase = i * outDim;

                for (int j = 0; j < windowSize; j++)
                {
                    int inFrame = 0;
                    if (j >= leftPad)
                    {
                        int off = j - leftPad;
                        inFrame = off > maxOff ? (inputFrames - 1) : (firstIn + off);
                    }
                    int srcBase = inFrame * inputDim;
                    int segDst = dstBase + j * inputDim;
                    Array.Copy(fbank, srcBase, output, segDst, inputDim);
                }

                // Apply CMVN: (x + neg_mean) * inv_stddev
                if (negMean != null && invStddev != null && negMean.Length == outDim)
                {
                    for (int d = 0; d < outDim; d++)
                    {
                        output[dstBase + d] = (output[dstBase + d] + negMean[d]) * invStddev[d];
                    }
                }
            }

            return (output, outputFrames);
        }
    }
}
