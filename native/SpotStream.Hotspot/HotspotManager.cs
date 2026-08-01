using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text.Json;
using Windows.Networking.Connectivity;
using Windows.Networking.NetworkOperators;

namespace SpotStream.Hotspot;

/// <summary>
/// Manages Windows mobile hotspot using WinRT APIs.
/// </summary>
public class HotspotManager
{
    private NetworkOperatorTetheringManager? _tetheringManager;

    /// <summary>
    /// Initialize the tethering manager. Must be called before other methods.
    /// </summary>
    public async Task<bool> InitializeAsync()
    {
        try
        {
            var connectionProfile = NetworkInformation.GetInternetConnectionProfile();
            if (connectionProfile == null)
            {
                // Try to get any network adapter that supports tethering
                var profiles = NetworkInformation.GetConnectionProfiles();
                connectionProfile = profiles.FirstOrDefault();
            }

            if (connectionProfile != null)
            {
                _tetheringManager = NetworkOperatorTetheringManager.CreateFromConnectionProfile(connectionProfile);
                return true;
            }
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine($"Init error: {ex.Message}");
        }

        return false;
    }

    /// <summary>
    /// Get current hotspot status as a JSON-serializable object.
    /// </summary>
    public HotspotStatus GetStatus()
    {
        if (_tetheringManager == null)
        {
            return new HotspotStatus
            {
                Active = false,
                Ssid = null,
                Password = null,
                Ip = null,
                ConnectedClients = 0,
                Error = "Not initialized"
            };
        }

        try
        {
            var config = _tetheringManager.GetCurrentAccessPointConfiguration();
            return new HotspotStatus
            {
                Active = _tetheringManager.TetheringOperationalState == TetheringOperationalState.On,
                Ssid = config.Ssid,
                Password = config.Passphrase,
                Ip = GetLocalIPAddress(),
                ConnectedClients = GetConnectedClients(),
                Error = null
            };
        }
        catch (Exception ex)
        {
            return new HotspotStatus
            {
                Active = false,
                Ssid = null,
                Password = null,
                Ip = null,
                ConnectedClients = 0,
                Error = ex.Message
            };
        }
    }

    /// <summary>
    /// Start the hotspot with the given SSID and password.
    /// </summary>
    public async Task<HotspotStatus> StartAsync(string ssid, string password)
    {
        if (_tetheringManager == null)
        {
            return new HotspotStatus { Active = false, Error = "Not initialized" };
        }

        try
        {
            var config = _tetheringManager.GetCurrentAccessPointConfiguration();
            config.Ssid = ssid;
            config.Passphrase = password;

            await _tetheringManager.ConfigureAccessPointAsync(config);

            // Start tethering
            var result = await _tetheringManager.StartTetheringAsync();
            if (result.Status == TetheringOperationStatus.Success)
            {
                return GetStatus();
            }

            return new HotspotStatus
            {
                Active = false,
                Error = $"Failed to start hotspot: {result.Status}"
            };
        }
        catch (Exception ex)
        {
            return new HotspotStatus
            {
                Active = false,
                Error = ex.Message
            };
        }
    }

    /// <summary>
    /// Stop the hotspot.
    /// </summary>
    public async Task<HotspotStatus> StopAsync()
    {
        if (_tetheringManager == null)
        {
            return new HotspotStatus { Active = false, Error = "Not initialized" };
        }

        try
        {
            await _tetheringManager.StopTetheringAsync();
            return GetStatus();
        }
        catch (Exception ex)
        {
            return new HotspotStatus { Active = false, Error = ex.Message };
        }
    }

    /// <summary>
    /// Get the local IP address of the machine.
    /// </summary>
    private static string? GetLocalIPAddress()
    {
        try
        {
            var host = Dns.GetHostEntry(Dns.GetHostName());
            foreach (var ip in host.AddressList)
            {
                if (ip.AddressFamily == AddressFamily.InterNetwork &&
                    !IPAddress.IsLoopback(ip) &&
                    !ip.ToString().StartsWith("169.254")) // Skip APIPA
                {
                    return ip.ToString();
                }
            }
        }
        catch { /* ignore */ }

        return null;
    }

    /// <summary>
    /// Estimate connected clients using ARP table. This is approximate;
    /// Windows doesn't expose connected client count directly through the tethering API.
    /// </summary>
    private static int GetConnectedClients()
    {
        // The tethering API in WinRT doesn't directly expose connected client count.
        // For now, we return 0 and rely on the Node.js layer to track WebSocket connections.
        return 0;
    }
}

/// <summary>
/// JSON-serializable hotspot status object.
/// </summary>
public class HotspotStatus
{
    public bool Active { get; set; }
    public string? Ssid { get; set; }
    public string? Password { get; set; }
    public string? Ip { get; set; }
    public int ConnectedClients { get; set; }
    public string? Error { get; set; }
}

/// <summary>
/// JSON command received from stdin.
/// </summary>
public class HotspotCommand
{
    public string Command { get; set; } = string.Empty;
    public string? Ssid { get; set; }
    public string? Password { get; set; }
}
