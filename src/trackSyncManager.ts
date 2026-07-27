import * as vscode from 'vscode';
import { PlaybackManager } from './playbackManager';
import { LibraryFetcher } from './libraryFetcher';

export interface Track {
  id: string;
  name: string;
  artist: string;
  album: string;
  duration: number;
  uri: string;
  source: 'spotify' | 'apple-music' | 'local';
  localPath?: string;
}

export class TrackSyncManager implements vscode.Disposable {
  private panel?: vscode.WebviewPanel;
  private libraryFetcher: LibraryFetcher;

  constructor(
    private context: vscode.ExtensionContext,
    private playbackManager: PlaybackManager
  ) {
    this.libraryFetcher = new LibraryFetcher();
  }

  public async showPanel() {
    if (this.panel) {
      this.panel.reveal();
      return;
    }

    this.panel = vscode.window.createWebviewPanel(
      'musikerTrackSync',
      'Track Sync Panel',
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true
      }
    );

    this.panel.webview.html = this.getWebviewContent();

    this.panel.webview.onDidReceiveMessage(
      async (message) => {
        switch (message.command) {
          case 'syncSpotify':
            await this.syncSpotify();
            break;
          case 'syncAppleMusic':
            await this.syncAppleMusic();
            break;
          case 'importLocal':
            await this.importLocalFiles();
            break;
          case 'getTracks':
            this.sendTracks();
            break;
        }
      },
      undefined,
      this.context.subscriptions
    );

    this.panel.onDidDispose(
      () => {
        this.panel = undefined;
      },
      undefined,
      this.context.subscriptions
    );
  }

  private async syncSpotify() {
    try {
      const tracks = await this.libraryFetcher.fetchSpotifyLibrary();
      await this.saveTracks(tracks);
      this.playbackManager.setTracks(tracks);
      this.panel?.webview.postMessage({ command: 'syncComplete', source: 'Spotify', count: tracks.length });
      vscode.window.showInformationMessage(`Synced ${tracks.length} tracks from Spotify`);
    } catch (error) {
      vscode.window.showErrorMessage(`Failed to sync Spotify: ${error}`);
    }
  }

  private async syncAppleMusic() {
    try {
      const tracks = await this.libraryFetcher.fetchAppleMusicLibrary();
      await this.saveTracks(tracks);
      this.playbackManager.setTracks(tracks);
      this.panel?.webview.postMessage({ command: 'syncComplete', source: 'Apple Music', count: tracks.length });
      vscode.window.showInformationMessage(`Synced ${tracks.length} tracks from Apple Music`);
    } catch (error) {
      vscode.window.showErrorMessage(`Failed to sync Apple Music: ${error}`);
    }
  }

  private async importLocalFiles() {
    const uris = await vscode.window.showOpenDialog({
      canSelectMany: true,
      openLabel: 'Import',
      filters: {
        'Audio Files': ['mp3', 'wav', 'm4a', 'flac']
      }
    });

    if (uris) {
      const tracks: Track[] = uris.map((uri, index) => ({
        id: `local-${Date.now()}-${index}`,
        name: uri.fsPath.split('/').pop() || 'Unknown',
        artist: 'Local',
        album: 'Local',
        duration: 0,
        uri: uri.toString(),
        source: 'local',
        localPath: uri.fsPath
      }));

      await this.saveTracks(tracks);
      this.playbackManager.setTracks(tracks);
      this.panel?.webview.postMessage({ command: 'syncComplete', source: 'Local', count: tracks.length });
      vscode.window.showInformationMessage(`Imported ${tracks.length} local files`);
    }
  }

  private async saveTracks(tracks: Track[]) {
    await this.context.globalState.update('musiker.tracks', tracks);
    await this.context.globalState.update('musiker.trackOrder', tracks.map(t => t.id));
  }

  private async sendTracks() {
    const tracks = this.context.globalState.get<Track[]>('musiker.tracks', []);
    this.panel?.webview.postMessage({ command: 'tracks', tracks });
  }

  private getWebviewContent(): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Track Sync Panel</title>
  <style>
    body {
      font-family: var(--vscode-font-family);
      padding: 20px;
      color: var(--vscode-foreground);
      background-color: var(--vscode-editor-background);
    }
    h1 {
      color: var(--vscode-foreground);
      margin-bottom: 20px;
    }
    .sync-options {
      display: flex;
      gap: 10px;
      margin-bottom: 20px;
    }
    button {
      padding: 10px 20px;
      background-color: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none;
      cursor: pointer;
      font-size: 14px;
    }
    button:hover {
      background-color: var(--vscode-button-hoverBackground);
    }
    .status {
      margin-top: 20px;
      padding: 10px;
      background-color: var(--vscode-editor-inactiveSelectionBackground);
      border-radius: 4px;
    }
    .track-count {
      margin-top: 10px;
      font-size: 14px;
    }
  </style>
</head>
<body>
  <h1>🎵 Track Sync Panel</h1>
  <div class="sync-options">
    <button onclick="syncSpotify()">Sync with Spotify</button>
    <button onclick="syncAppleMusic()">Sync with Apple Music</button>
    <button onclick="importLocal()">Import Local MP3s</button>
  </div>
  <div class="status" id="status">Ready to sync</div>
  <div class="track-count" id="trackCount"></div>

  <script>
    const vscode = acquireVsCodeApi();

    function syncSpotify() {
      document.getElementById('status').textContent = 'Syncing with Spotify...';
      vscode.postMessage({ command: 'syncSpotify' });
    }

    function syncAppleMusic() {
      document.getElementById('status').textContent = 'Syncing with Apple Music...';
      vscode.postMessage({ command: 'syncAppleMusic' });
    }

    function importLocal() {
      document.getElementById('status').textContent = 'Importing local files...';
      vscode.postMessage({ command: 'importLocal' });
    }

    window.addEventListener('message', event => {
      const message = event.data;
      if (message.command === 'syncComplete') {
        document.getElementById('status').textContent = \`Synced \${message.count} tracks from \${message.source}\`;
        document.getElementById('trackCount').textContent = \`Total tracks: \${message.count}\`;
      }
    });

    // Request tracks on load
    vscode.postMessage({ command: 'getTracks' });
  </script>
</body>
</html>`;
  }

  dispose() {
    this.panel?.dispose();
  }
}
