using System.Text.Json;
using SpotStream.Hotspot;

/// <summary>
/// SpotStream Hotspot Manager — Windows native helper.
///
/// Communicates via JSON over stdin/stdout.
/// Input:  {"command":"start|stop|status|share|unshare","ssid":"...","password":"..."}
/// Output: JSON hotspot status object.
///
/// Status code 0 = success, 1 = error.
/// </summary>
class Program
{
    private static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };

    static async Task<int> Main(string[] args)
    {
        var manager = new HotspotManager();

        // Read command from stdin
        string? line;
        while ((line = Console.ReadLine()) != null)
        {
            if (string.IsNullOrWhiteSpace(line)) continue;

            HotspotCommand? cmd;
            try
            {
                cmd = JsonSerializer.Deserialize<HotspotCommand>(line, JsonOpts);
            }
            catch
            {
                WriteError("Invalid JSON");
                continue;
            }

            if (cmd == null || string.IsNullOrEmpty(cmd.Command))
            {
                WriteError("Missing 'command' field");
                continue;
            }

            try
            {
                var status = await ExecuteCommand(manager, cmd);
                WriteJson(status);
            }
            catch (Exception ex)
            {
                WriteError(ex.Message);
            }
        }

        return 0;
    }

    static async Task<HotspotStatus> ExecuteCommand(HotspotManager manager, HotspotCommand cmd)
    {
        await manager.InitializeAsync();

        return cmd.Command.ToLowerInvariant() switch
        {
            "start" => await manager.StartAsync(
                cmd.Ssid ?? "SpotStream",
                cmd.Password ?? GeneratePassword()
            ),
            "stop" => await manager.StopAsync(),
            "status" => manager.GetStatus(),
            _ => new HotspotStatus { Active = false, Error = $"Unknown command: {cmd.Command}" }
        };
    }

    static void WriteJson(object obj)
    {
        var json = JsonSerializer.Serialize(obj, JsonOpts);
        Console.WriteLine(json);
    }

    static void WriteError(string message)
    {
        var error = new HotspotStatus { Active = false, Error = message };
        WriteJson(error);
    }

    /// <summary>
    /// Generate a random 12-character password for the hotspot.
    /// </summary>
    static string GeneratePassword()
    {
        const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
        var rng = Random.Shared;
        return new string(Enumerable.Range(0, 12).Select(_ => chars[rng.Next(chars.Length)]).ToArray());
    }
}
