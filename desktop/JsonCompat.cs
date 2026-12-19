using System;
using System.Collections;
using System.Collections.Generic;
using System.Text.Encodings.Web;
using System.Text.Json;

namespace KineticLyricsBridge
{
    /// <summary>
    /// Lightweight .NET 8 drop-in compatibility layer matching .NET Framework's
    /// JavaScriptSerializer object graph (Dictionary&lt;string, object&gt; / object[] / primitives),
    /// powered by System.Text.Json for native compiled speed.
    /// </summary>
    public class JavaScriptSerializer
    {
        public int MaxJsonLength { get; set; } = 128 * 1024 * 1024;

        private static readonly JsonSerializerOptions SerializeOpts = new JsonSerializerOptions
        {
            Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
            WriteIndented = false,
            MaxDepth = 128
        };

        private static readonly JsonDocumentOptions ParseOpts = new JsonDocumentOptions
        {
            AllowTrailingCommas = true,
            CommentHandling = JsonCommentHandling.Skip,
            MaxDepth = 128
        };

        public string Serialize(object obj)
        {
            return JsonSerializer.Serialize(obj, SerializeOpts);
        }

        public T Deserialize<T>(string input)
        {
            if (string.IsNullOrWhiteSpace(input)) return default(T);
            using (var doc = JsonDocument.Parse(input, ParseOpts))
            {
                object converted = ConvertElement(doc.RootElement);
                if (converted == null) return default(T);
                if (converted is T typed) return typed;
                if (typeof(T) == typeof(object)) return (T)converted;
                if (typeof(T) == typeof(object[]) && converted is object[] arr) return (T)(object)arr;
                if (typeof(T) == typeof(Dictionary<string, object>) && converted is Dictionary<string, object> dict) return (T)(object)dict;
                return JsonSerializer.Deserialize<T>(input);
            }
        }

        private static object ConvertElement(JsonElement el)
        {
            switch (el.ValueKind)
            {
                case JsonValueKind.Object:
                {
                    var dict = new Dictionary<string, object>(StringComparer.Ordinal);
                    foreach (var prop in el.EnumerateObject())
                    {
                        dict[prop.Name] = ConvertElement(prop.Value);
                    }
                    return dict;
                }
                case JsonValueKind.Array:
                {
                    var list = new List<object>();
                    foreach (var item in el.EnumerateArray())
                    {
                        list.Add(ConvertElement(item));
                    }
                    return list.ToArray();
                }
                case JsonValueKind.String:
                    return el.GetString();
                case JsonValueKind.Number:
                    if (el.TryGetInt32(out int i32)) return i32;
                    if (el.TryGetInt64(out long i64)) return i64;
                    return el.GetDouble();
                case JsonValueKind.True:
                    return true;
                case JsonValueKind.False:
                    return false;
                case JsonValueKind.Null:
                case JsonValueKind.Undefined:
                default:
                    return null;
            }
        }
    }
}
