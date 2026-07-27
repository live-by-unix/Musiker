import * as vscode from 'vscode';
import * as child_process from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import { Track } from './trackSyncManager';

export class LibraryFetcher {
  private platform: string;

  constructor() {
    this.platform = os.platform();
  }

  public async fetchSpotifyLibrary(): Promise<Track[]> {
    switch (this.platform) {
      case 'darwin':
        return this.fetchSpotifyMacOS();
      case 'win32':
        return this.fetchSpotifyWindows();
      case 'linux':
        return this.fetchSpotifyLinux();
      default:
        throw new Error(`Unsupported platform: ${this.platform}`);
    }
  }

  public async fetchAppleMusicLibrary(): Promise<Track[]> {
    switch (this.platform) {
      case 'darwin':
        return this.fetchAppleMusicMacOS();
      case 'win32':
        return this.fetchAppleMusicWindows();
      default:
        throw new Error(`Apple Music is only supported on macOS and Windows`);
    }
  }

  private async fetchSpotifyMacOS(): Promise<Track[]> {
    const script = `
      tell application "Spotify"
        if it is running then
          set trackCount to 0
          set trackList to {}
          
          -- Get current playlist tracks
          try
            set currentTrack to current track
            set trackName to name of currentTrack
            set trackArtist to artist of currentTrack
            set trackAlbum to album of currentTrack
            set trackDuration to duration of currentTrack
            set trackUri to id of currentTrack
            
            set end of trackList to trackName & "|||" & trackArtist & "|||" & trackAlbum & "|||" & trackDuration & "|||" & trackUri
            set trackCount to trackCount + 1
          end try
          
          return trackList
        else
          return "Spotify is not running"
        end if
      end tell
    `;

    try {
      const result = await this.executeAppleScript(script);
      if (result === 'Spotify is not running') {
        throw new Error('Spotify is not running');
      }

      return this.parseAppleScriptResult(result, 'spotify');
    } catch (error) {
      throw new Error(`Failed to fetch Spotify library: ${error}`);
    }
  }

  private async fetchAppleMusicMacOS(): Promise<Track[]> {
    const script = `
      tell application "Music"
        if it is running then
          set trackList to {}
          
          -- Get library tracks
          try
            set libraryTracks to every track of library playlist 1
            repeat with i from 1 to (count of libraryTracks)
              if i > 100 then exit repeat -- Limit to 100 tracks for performance
              set currentTrack to item i of libraryTracks
              set trackName to name of currentTrack
              set trackArtist to artist of currentTrack
              set trackAlbum to album of currentTrack
              set trackDuration to duration of currentTrack
              set trackLocation to location of currentTrack
              
              if trackLocation is not missing value then
                set trackUri to POSIX path of trackLocation
                set end of trackList to trackName & "|||" & trackArtist & "|||" & trackAlbum & "|||" & trackDuration & "|||" & trackUri
              end if
            end repeat
          end try
          
          return trackList
        else
          return "Music is not running"
        end if
      end tell
    `;

    try {
      const result = await this.executeAppleScript(script);
      if (result === 'Music is not running') {
        throw new Error('Music is not running');
      }

      return this.parseAppleScriptResult(result, 'apple-music');
    } catch (error) {
      throw new Error(`Failed to fetch Apple Music library: ${error}`);
    }
  }

  private async fetchSpotifyWindows(): Promise<Track[]> {
    // Windows implementation using COM automation or media keys
    // For now, return empty array as Spotify Windows API requires OAuth
    vscode.window.showWarningMessage('Spotify sync on Windows requires Spotify to be running. Limited functionality available.');
    return [];
  }

  private async fetchAppleMusicWindows(): Promise<Track[]> {
    // Windows implementation using iTunes COM automation
    try {
      const script = `
        var iTunes = WScript.CreateObject("iTunes.Application");
        var tracks = iTunes.LibraryPlaylist.Tracks;
        var trackList = [];
        
        for (var i = 1; i <= Math.min(tracks.Count, 100); i++) {
          var track = tracks.Item(i);
          trackList.push(track.Name + "|||" + track.Artist + "|||" + track.Album + "|||" + track.Duration + "|||" + track.Location);
        }
        
        WScript.Echo(trackList.join("\\n"));
      `;

      const result = await this.executeJScript(script);
      return this.parseJScriptResult(result, 'apple-music');
    } catch (error) {
      throw new Error(`Failed to fetch iTunes library: ${error}`);
    }
  }

  private async fetchSpotifyLinux(): Promise<Track[]> {
    // Linux implementation using MPRIS DBus
    try {
      const result = await this.executeCommand('dbus-send --print-reply --dest=org.mpris.MediaPlayer2.spotify /org/mpris/MediaPlayer2 org.freedesktop.DBus.Properties.Get string:"org.mpris.MediaPlayer2.Player" string:"Metadata"');
      
      // Parse DBus response for track info
      // This is a simplified implementation
      const tracks: Track[] = [];
      
      // For now, return empty array as full MPRIS parsing is complex
      vscode.window.showInformationMessage('Spotify Linux sync: Limited functionality via MPRIS');
      return tracks;
    } catch (error) {
      throw new Error(`Failed to fetch Spotify library: ${error}`);
    }
  }

  private async executeAppleScript(script: string): Promise<string> {
    return new Promise((resolve, reject) => {
      child_process.exec(`osascript -e '${script}'`, (error, stdout, stderr) => {
        if (error) {
          reject(stderr || error);
        } else {
          resolve(stdout.trim());
        }
      });
    });
  }

  private async executeJScript(script: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const tempFile = `/tmp/itunes_script_${Date.now()}.js`;
      fs.writeFileSync(tempFile, script);
      
      child_process.exec(`cscript //NoLogo ${tempFile}`, (error, stdout, stderr) => {
        fs.unlinkSync(tempFile);
        if (error) {
          reject(stderr || error);
        } else {
          resolve(stdout.trim());
        }
      });
    });
  }

  private async executeCommand(command: string): Promise<string> {
    return new Promise((resolve, reject) => {
      child_process.exec(command, (error, stdout, stderr) => {
        if (error) {
          reject(stderr || error);
        } else {
          resolve(stdout.trim());
        }
      });
    });
  }

  private parseAppleScriptResult(result: string, source: 'spotify' | 'apple-music'): Track[] {
    const tracks: Track[] = [];
    const lines = result.split(', ').filter(line => line.includes('|||'));

    lines.forEach((line, index) => {
      const parts = line.split('|||');
      if (parts.length >= 4) {
        tracks.push({
          id: `${source}-${Date.now()}-${index}`,
          name: parts[0] || 'Unknown',
          artist: parts[1] || 'Unknown',
          album: parts[2] || 'Unknown',
          duration: parseFloat(parts[3]) || 0,
          uri: parts[4] || '',
          source: source,
          localPath: source === 'apple-music' ? parts[4] : undefined
        });
      }
    });

    return tracks;
  }

  private parseJScriptResult(result: string, source: 'spotify' | 'apple-music'): Track[] {
    const tracks: Track[] = [];
    const lines = result.split('\n').filter(line => line.includes('|||'));

    lines.forEach((line, index) => {
      const parts = line.split('|||');
      if (parts.length >= 4) {
        tracks.push({
          id: `${source}-${Date.now()}-${index}`,
          name: parts[0] || 'Unknown',
          artist: parts[1] || 'Unknown',
          album: parts[2] || 'Unknown',
          duration: parseFloat(parts[3]) || 0,
          uri: parts[4] || '',
          source: source,
          localPath: parts[4]
        });
      }
    });

    return tracks;
  }
}
