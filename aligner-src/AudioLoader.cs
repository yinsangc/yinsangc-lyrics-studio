using System;
using System.IO;
using NAudio.Wave;
using NAudio.Wave.SampleProviders;

namespace YinsangcVocalAligner
{
    public sealed class StereoAudio
    {
        public int SampleRate;
        public float[] Left;
        public float[] Right;
        public double DurationSec => Left != null && SampleRate > 0 ? (double)Left.Length / SampleRate : 0.0;
    }

    public static class AudioLoader
    {
        /// <summary>
        /// Decodes FLAC / MP3 / M4A / AAC / WAV / MP4 natively via Windows MediaFoundation (zero FFmpeg needed)
        /// into stereo float PCM at targetSampleRate (default 44100 Hz for MDX-Net vocal separation).
        /// </summary>
        public static StereoAudio LoadStereo(string filePath, int targetSampleRate = 44100)
        {
            if (string.IsNullOrWhiteSpace(filePath) || !File.Exists(filePath))
                throw new FileNotFoundException("Audio file not found", filePath);

            WaveStream reader = null;
            try
            {
                string ext = Path.GetExtension(filePath).ToLowerInvariant();
                if (ext == ".wav")
                {
                    reader = new WaveFileReader(filePath);
                }
                else
                {
                    reader = new MediaFoundationReader(filePath);
                }

                ISampleProvider sp = reader.ToSampleProvider();
                int srcSr = sp.WaveFormat.SampleRate;
                int srcCh = sp.WaveFormat.Channels;

                if (srcCh == 1)
                {
                    sp = new MonoToStereoSampleProvider(sp);
                }
                else if (srcCh > 2)
                {
                    // Take first two channels
                    var mux = new MultiplexingSampleProvider(new[] { sp }, 2);
                    mux.ConnectInputToOutput(0, 0);
                    mux.ConnectInputToOutput(1, 1);
                    sp = mux;
                }

                if (srcSr != targetSampleRate)
                {
                    sp = new WdlResamplingSampleProvider(sp, targetSampleRate);
                }

                int estFrames = (int)Math.Ceiling(reader.TotalTime.TotalSeconds * targetSampleRate) + targetSampleRate;
                if (estFrames < targetSampleRate) estFrames = targetSampleRate * 10;

                float[] left = new float[estFrames];
                float[] right = new float[estFrames];
                int totalFrames = 0;

                float[] buf = new float[32768];
                int read;
                while ((read = sp.Read(buf, 0, buf.Length)) > 0)
                {
                    int frames = read / 2;
                    if (totalFrames + frames > left.Length)
                    {
                        int nextLen = Math.Max(left.Length * 2, totalFrames + frames + targetSampleRate);
                        Array.Resize(ref left, nextLen);
                        Array.Resize(ref right, nextLen);
                    }
                    for (int i = 0; i < frames; i++)
                    {
                        left[totalFrames + i] = buf[i * 2];
                        right[totalFrames + i] = buf[i * 2 + 1];
                    }
                    totalFrames += frames;
                }

                Array.Resize(ref left, totalFrames);
                Array.Resize(ref right, totalFrames);

                return new StereoAudio
                {
                    SampleRate = targetSampleRate,
                    Left = left,
                    Right = right
                };
            }
            finally
            {
                reader?.Dispose();
            }
        }

        /// <summary>
        /// High-quality anti-aliased linear+box-filter downsample from stereo 44.1kHz (or any rate) to 16kHz mono float [-1, 1].
        /// </summary>
        public static float[] DownmixAndResampleTo16k(float[] left, float[] right, int srcSampleRate)
        {
            int srcLen = left.Length;
            float[] mono = new float[srcLen];
            if (right != null && right.Length == srcLen)
            {
                for (int i = 0; i < srcLen; i++) mono[i] = 0.5f * (left[i] + right[i]);
            }
            else
            {
                Array.Copy(left, mono, srcLen);
            }

            const int dstRate = 16000;
            if (srcSampleRate == dstRate) return mono;

            // Simple 1-pole lowpass pre-filter at ~7200 Hz before decimation to prevent aliasing
            double fc = 7200.0;
            double a = 1.0 - Math.Exp(-2.0 * Math.PI * fc / srcSampleRate);
            float af = (float)a;
            float lp = 0f;
            for (int i = 0; i < srcLen; i++)
            {
                lp += af * (mono[i] - lp);
                mono[i] = lp;
            }

            int dstLen = (int)Math.Floor((double)srcLen * dstRate / srcSampleRate);
            float[] dst = new float[Math.Max(1, dstLen)];
            double ratio = (double)srcSampleRate / dstRate;
            for (int i = 0; i < dstLen; i++)
            {
                double pos = i * ratio;
                int idx = (int)pos;
                float frac = (float)(pos - idx);
                float s0 = idx < srcLen ? mono[idx] : 0f;
                float s1 = (idx + 1) < srcLen ? mono[idx + 1] : s0;
                dst[i] = s0 + (s1 - s0) * frac;
            }
            return dst;
        }

        /// <summary>
        /// Computes 100 Hz (10ms) RMS vocal envelope from clean 16kHz acapella mono audio.
        /// </summary>
        public static float[] ComputeEnvelope100Hz(float[] pcm16k)
        {
            const int hop = 160; // 10ms at 16kHz
            int frames = Math.Max(1, pcm16k.Length / hop);
            float[] env = new float[frames];
            for (int h = 0; h < frames; h++)
            {
                int baseIdx = h * hop;
                int end = Math.Min(pcm16k.Length, baseIdx + hop);
                double sumSq = 0;
                for (int i = baseIdx; i < end; i++)
                {
                    double v = pcm16k[i];
                    sumSq += v * v;
                }
                env[h] = (float)Math.Sqrt(sumSq / Math.Max(1, end - baseIdx));
            }
            return env;
        }
    }
}
