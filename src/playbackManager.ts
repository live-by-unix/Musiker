import * as vscode from 'vscode';
import { StatusBarManager } from './statusBar';
import { Track } from './trackSyncManager';

export interface PlaybackState {
  isPlaying: boolean;
  currentTrackIndex: number;
  isShuffled: boolean;
  isLooping: boolean;
  volume: number;
}

export class PlaybackManager implements vscode.Disposable {
  private panel?: vscode.WebviewPanel;
  private audioWebview?: vscode.WebviewPanel;
  private tracks: Track[] = [];
  private state: PlaybackState = {
    isPlaying: false,
    currentTrackIndex: 0,
    isShuffled: false,
    isLooping: false,
    volume: 1.0
  };

  constructor(
    private context: vscode.ExtensionContext,
    private statusBarManager: StatusBarManager
  ) {
    this.statusBarManager.setPlaybackManager(this);
    this.loadState();
  }

  private async loadState() {
    const savedState = this.context.globalState.get<PlaybackState>('musiker.playbackState');
    if (savedState) {
      this.state = { ...this.state, ...savedState };
    }

    const savedTracks = this.context.globalState.get<Track[]>('musiker.tracks', []);
    if (savedTracks.length > 0) {
      this.tracks = savedTracks;
    }
  }

  private async saveState() {
    await this.context.globalState.update('musiker.playbackState', this.state);
  }

  private async createAudioWebview() {
    this.audioWebview = vscode.window.createWebviewPanel(
      'musikerAudio',
      'Audio Playback',
      vscode.ViewColumn.Three,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.file('/'), vscode.Uri.file('/Users')]
      }
    );

    this.audioWebview.webview.html = this.getAudioWebviewContent();

    this.audioWebview.webview.onDidReceiveMessage(
      (message: any) => {
        switch (message.command) {
          case 'trackEnded':
            this.onTrackEnded();
            break;
        }
      },
      undefined,
      this.context.subscriptions
    );

    this.audioWebview.onDidDispose(
      () => {
        console.log('[Musiker] Audio webview disposed');
        this.audioWebview = undefined;
      },
      undefined,
      this.context.subscriptions
    );
  }

  private getAudioWebviewContent(): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Audio Playback</title>
  <style>
    body {
      font-family: sans-serif;
      padding: 20px;
      background-color: #1e1e1e;
      color: #d4d4d4;
    }
    #status {
      margin-bottom: 10px;
      padding: 10px;
      background-color: #2d2d2d;
      border-radius: 4px;
    }
    #audioDebug {
      margin-top: 10px;
      padding: 10px;
      background-color: #2d2d2d;
      border-radius: 4px;
      font-family: monospace;
      font-size: 12px;
      max-height: 200px;
      overflow-y: auto;
    }
    audio {
      width: 100%;
      margin-top: 10px;
    }
  </style>
</head>
<body>
  <div id="status">Ready to play</div>
  <audio id="audioPlayer" controls></audio>
  <div id="audioDebug"></div>

  <script>
    const vscode = acquireVsCodeApi();
    const audioElement = document.getElementById('audioPlayer');
    const statusDiv = document.getElementById('status');
    const debugDiv = document.getElementById('audioDebug');

    function log(message) {
      console.log(message);
      debugDiv.innerHTML += message + '<br>';
      debugDiv.scrollTop = debugDiv.scrollHeight;
    }

    function setStatus(message) {
      statusDiv.textContent = message;
      log(message);
    }

    function playTrack(track) {
      log('[Musiker Audio Webview] playTrack() called with track: ' + JSON.stringify(track));
      
      if (!track.webviewUri) {
        setStatus('ERROR: No webviewUri in track');
        log('ERROR: No webviewUri in track: ' + JSON.stringify(track));
        return;
      }

      setStatus('Loading: ' + track.name);
      log('Setting audio source to: ' + track.webviewUri);
      
      audioElement.src = track.webviewUri;
      audioElement.load();
      
      audioElement.onloadedmetadata = () => {
        setStatus('Loaded: ' + track.name + ' (Duration: ' + audioElement.duration + 's)');
        log('Audio metadata loaded, duration: ' + audioElement.duration);
      };
      
      audioElement.oncanplay = () => {
        setStatus('Can play: ' + track.name);
        log('Audio can play');
      };
      
      audioElement.onplay = () => {
        setStatus('Playing: ' + track.name);
        log('Audio started playing');
      };
      
      audioElement.onended = () => {
        setStatus('Ended: ' + track.name);
        log('Audio ended');
        vscode.postMessage({ command: 'trackEnded' });
      };
      
      audioElement.onerror = (error) => {
        setStatus('ERROR: Failed to play ' + track.name);
        log('ERROR: Error playing audio');
        log('Audio error code: ' + audioElement.error?.code);
        log('Audio error message: ' + audioElement.error?.message);
      };
      
      audioElement.onwaiting = () => {
        log('Audio buffering...');
      };
      
      audioElement.onplaying = () => {
        setStatus('Playing: ' + track.name);
        log('Audio is playing');
      };

      const playPromise = audioElement.play();
      if (playPromise !== undefined) {
        playPromise.then(() => {
          setStatus('Playing: ' + track.name);
          log('Play promise resolved successfully');
        }).catch(error => {
          setStatus('ERROR: Play failed - ' + error.message);
          log('ERROR: Play promise rejected: ' + error.message);
          log('Note: Autoplay may be blocked. Try clicking the audio element.');
        });
      }
    }

    function pauseAudio() {
      audioElement.pause();
      setStatus('Paused');
      log('Audio paused');
    }

    window.addEventListener('message', event => {
      const message = event.data;
      log('[Musiker Audio Webview] Received message: ' + JSON.stringify(message));
      
      switch (message.command) {
        case 'play':
          log('[Musiker Audio Webview] Play command received');
          playTrack(message.track);
          break;
        case 'pause':
          log('[Musiker Audio Webview] Pause command received');
          pauseAudio();
          break;
        default:
          log('[Musiker Audio Webview] Unknown command: ' + message.command);
      }
    });

    log('Audio webview initialized');
  </script>
</body>
</html>`;
  }

  public setTracks(tracks: Track[]) {
    console.log('[Musiker] setTracks() called with', tracks.length, 'tracks');
    this.tracks = tracks;
    this.state.currentTrackIndex = 0;
    console.log('[Musiker] First track:', tracks[0]);
    this.saveState();
  }

  public togglePlayPause() {
    console.log('[Musiker] togglePlayPause() called');
    console.log('[Musiker] Current tracks count:', this.tracks.length);
    
    if (this.tracks.length === 0) {
      console.log('[Musiker] No tracks loaded');
      vscode.window.showWarningMessage('No tracks loaded. Please sync tracks first.');
      return;
    }

    this.state.isPlaying = !this.state.isPlaying;
    console.log('[Musiker] New playing state:', this.state.isPlaying);
    this.saveState();
    this.statusBarManager.updatePlaying(this.state.isPlaying, this.getCurrentTrack()?.name);

    if (this.panel) {
      this.panel.webview.postMessage({
        command: 'playbackStateChanged',
        state: this.state
      });
    }

    if (this.state.isPlaying) {
      this.play();
    } else {
      this.pause();
    }
  }

  public async play() {
    const track = this.getCurrentTrack();
    if (!track) {
      console.log('[Musiker] play() called but no track found');
      return;
    }

    console.log('[Musiker] play() called for track:', track.name);
    console.log('[Musiker] Track localPath:', track.localPath);
    console.log('[Musiker] Track source:', track.source);

    // Ensure audio webview exists for background playback
    if (!this.audioWebview) {
      await this.createAudioWebview();
    }

    if (!this.audioWebview) {
      console.error('[Musiker] Failed to create audio webview');
      return;
    }

    const webviewUri = track.localPath ? this.audioWebview.webview.asWebviewUri(vscode.Uri.file(track.localPath)).toString() : undefined;
    console.log('[Musiker] Converted webview URI:', webviewUri);
    
    const trackWithUri = {
      ...track,
      webviewUri: webviewUri
    };
    
    console.log('[Musiker] Sending play command to audio webview with track:', trackWithUri);
    
    this.audioWebview.webview.postMessage({
      command: 'play',
      track: trackWithUri
    });
  }

  public pause() {
    if (this.audioWebview) {
      this.audioWebview.webview.postMessage({
        command: 'pause'
      });
    }
    if (this.panel) {
      this.panel.webview.postMessage({
        command: 'pause'
      });
    }
  }

  public nextTrack() {
    if (this.tracks.length === 0) return;

    if (this.state.isShuffled) {
      this.state.currentTrackIndex = Math.floor(Math.random() * this.tracks.length);
    } else {
      this.state.currentTrackIndex = (this.state.currentTrackIndex + 1) % this.tracks.length;
    }

    this.saveState();
    this.statusBarManager.updatePlaying(this.state.isPlaying, this.getCurrentTrack()?.name);

    if (this.state.isPlaying) {
      this.play();
    }

    if (this.panel) {
      this.panel.webview.postMessage({
        command: 'trackChanged',
        track: this.getCurrentTrack(),
        index: this.state.currentTrackIndex
      });
    }
  }

  public previousTrack() {
    if (this.tracks.length === 0) return;

    this.state.currentTrackIndex = this.state.currentTrackIndex === 0 
      ? this.tracks.length - 1 
      : this.state.currentTrackIndex - 1;

    this.saveState();
    this.statusBarManager.updatePlaying(this.state.isPlaying, this.getCurrentTrack()?.name);

    if (this.state.isPlaying) {
      this.play();
    }

    if (this.panel) {
      this.panel.webview.postMessage({
        command: 'trackChanged',
        track: this.getCurrentTrack(),
        index: this.state.currentTrackIndex
      });
    }
  }

  public toggleShuffle() {
    this.state.isShuffled = !this.state.isShuffled;
    this.saveState();
    vscode.window.showInformationMessage(`Shuffle ${this.state.isShuffled ? 'enabled' : 'disabled'}`);

    if (this.panel) {
      this.panel.webview.postMessage({
        command: 'shuffleChanged',
        isShuffled: this.state.isShuffled
      });
    }
  }

  public toggleLoop() {
    this.state.isLooping = !this.state.isLooping;
    this.saveState();
    vscode.window.showInformationMessage(`Loop ${this.state.isLooping ? 'enabled' : 'disabled'}`);

    if (this.panel) {
      this.panel.webview.postMessage({
        command: 'loopChanged',
        isLooping: this.state.isLooping
      });
    }
  }

  private onTrackEnded() {
    if (this.state.isLooping) {
      this.play();
    } else {
      this.nextTrack();
    }
  }

  private getCurrentTrack(): Track | undefined {
    return this.tracks[this.state.currentTrackIndex];
  }

  public async showPanel() {
    if (this.panel) {
      this.panel.reveal();
      return;
    }

    this.panel = vscode.window.createWebviewPanel(
      'musikerPlayback',
      'Playback Panel',
      vscode.ViewColumn.Two,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.file('/'), vscode.Uri.file('/Users')]
      }
    );

    this.panel.webview.html = this.getWebviewContent();

    this.panel.webview.onDidReceiveMessage(
      (message: any) => {
        switch (message.command) {
          case 'togglePlay':
            this.togglePlayPause();
            break;
          case 'next':
            this.nextTrack();
            break;
          case 'previous':
            this.previousTrack();
            break;
          case 'toggleShuffle':
            this.toggleShuffle();
            break;
          case 'toggleLoop':
            this.toggleLoop();
            break;
          case 'reorderTracks':
            this.reorderTracks(message.newOrder);
            break;
          case 'getInitialState':
            this.sendInitialState();
            break;
          case 'trackEnded':
            this.onTrackEnded();
            break;
        }
      },
      undefined,
      this.context.subscriptions
    );

    this.panel.onDidChangeViewState(
      (e) => {
        console.log('[Musiker] Panel view state changed, visible:', e.webviewPanel.visible);
        if (!e.webviewPanel.visible && this.state.isPlaying) {
          console.log('[Musiker] Panel hidden while playing, keeping it alive in background');
        }
      },
      undefined,
      this.context.subscriptions
    );

    this.panel.onDidDispose(
      () => {
        console.log('[Musiker] Panel disposed');
        this.panel = undefined;
        // Keep audio webview alive for background playback
      },
      undefined,
      this.context.subscriptions
    );

    this.sendInitialState();
  }

  private sendInitialState() {
    if (!this.panel) return;

    this.panel.webview.postMessage({
      command: 'initialState',
      state: this.state,
      tracks: this.tracks,
      currentTrack: this.getCurrentTrack()
    });
  }

  private async reorderTracks(newOrder: string[]) {
    const trackMap = new Map(this.tracks.map(t => [t.id, t]));
    const reorderedTracks: Track[] = [];

    newOrder.forEach(id => {
      const track = trackMap.get(id);
      if (track) {
        reorderedTracks.push(track);
      }
    });

    this.tracks = reorderedTracks;
    await this.context.globalState.update('musiker.tracks', this.tracks);
    await this.context.globalState.update('musiker.trackOrder', newOrder);
    
    // Update panel if open
    if (this.panel) {
      this.sendInitialState();
    }
  }

  private getWebviewContent(): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Playback Panel</title>
  <style>
    body {
      font-family: var(--vscode-font-family);
      padding: 20px;
      color: var(--vscode-foreground);
      background-color: var(--vscode-editor-background);
    }
    .now-playing {
      text-align: center;
      margin-bottom: 20px;
      padding: 20px;
      background-color: var(--vscode-editor-inactiveSelectionBackground);
      border-radius: 8px;
    }
    .track-name {
      font-size: 18px;
      font-weight: bold;
      margin-bottom: 5px;
    }
    .track-artist {
      font-size: 14px;
      color: var(--vscode-descriptionForeground);
    }
    .controls {
      display: flex;
      justify-content: center;
      gap: 15px;
      margin-bottom: 20px;
    }
    button {
      padding: 10px 15px;
      background-color: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none;
      cursor: pointer;
      font-size: 16px;
      border-radius: 4px;
    }
    button:hover {
      background-color: var(--vscode-button-hoverBackground);
    }
    button.active {
      background-color: var(--vscode-button-secondaryHoverBackground);
    }
    .track-list {
      margin-top: 20px;
    }
    .track-item {
      padding: 10px;
      margin-bottom: 5px;
      background-color: var(--vscode-editor-inactiveSelectionBackground);
      border-radius: 4px;
      cursor: move;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .track-item:hover {
      background-color: var(--vscode-editor-selectionBackground);
    }
    .track-item.current {
      border-left: 3px solid var(--vscode-button-background);
    }
    .track-info {
      flex: 1;
    }
    .track-info-name {
      font-weight: bold;
    }
    .track-info-artist {
      font-size: 12px;
      color: var(--vscode-descriptionForeground);
    }
    .drag-handle {
      cursor: move;
      padding: 0 10px;
    }
  </style>
</head>
<body>
  <div class="now-playing">
    <div class="track-name" id="trackName">No track loaded</div>
    <div class="track-artist" id="trackArtist">-</div>
  </div>

  <div class="controls">
    <button id="previousBtn" onclick="previous()">⏮</button>
    <button id="playBtn" onclick="togglePlay()">▶</button>
    <button id="nextBtn" onclick="next()">⏭</button>
    <button id="shuffleBtn" onclick="toggleShuffle()">🔀</button>
    <button id="loopBtn" onclick="toggleLoop()">🔁</button>
  </div>

  <div class="track-list">
    <h3>Track Manager</h3>
    <div id="trackList"></div>
  </div>

  <script>
    const vscode = acquireVsCodeApi();
    let state = {
      isPlaying: false,
      currentTrackIndex: 0,
      isShuffled: false,
      isLooping: false
    };
    let tracks = [];

    function togglePlay() {
      vscode.postMessage({ command: 'togglePlay' });
    }

    function next() {
      vscode.postMessage({ command: 'next' });
    }

    function previous() {
      vscode.postMessage({ command: 'previous' });
    }

    function toggleShuffle() {
      vscode.postMessage({ command: 'toggleShuffle' });
    }

    function toggleLoop() {
      vscode.postMessage({ command: 'toggleLoop' });
    }

    function updateUI() {
      document.getElementById('playBtn').textContent = state.isPlaying ? '⏸' : '▶';
      document.getElementById('shuffleBtn').classList.toggle('active', state.isShuffled);
      document.getElementById('loopBtn').classList.toggle('active', state.isLooping);
      
      const currentTrack = tracks[state.currentTrackIndex];
      if (currentTrack) {
        document.getElementById('trackName').textContent = currentTrack.name;
        document.getElementById('trackArtist').textContent = currentTrack.artist;
      } else {
        document.getElementById('trackName').textContent = 'No track loaded';
        document.getElementById('trackArtist').textContent = '-';
      }
    }

    function renderTrackList() {
      const trackList = document.getElementById('trackList');
      trackList.innerHTML = '';
      
      if (tracks.length === 0) {
        trackList.innerHTML = '<p style="color: var(--vscode-descriptionForeground)">No tracks loaded. Open Track Sync Panel to import tracks.</p>';
        return;
      }
      
      tracks.forEach((track, index) => {
        const item = document.createElement('div');
        item.className = 'track-item' + (index === state.currentTrackIndex ? ' current' : '');
        item.draggable = true;
        item.dataset.index = index;
        
        item.innerHTML = \`
          <span class="drag-handle">⋮⋮</span>
          <div class="track-info">
            <div class="track-info-name">\${track.name}</div>
            <div class="track-info-artist">\${track.artist}</div>
          </div>
        \`;
        
        item.addEventListener('dragstart', handleDragStart);
        item.addEventListener('dragover', handleDragOver);
        item.addEventListener('drop', handleDrop);
        item.addEventListener('dragend', handleDragEnd);
        
        trackList.appendChild(item);
      });
    }

    let draggedItem = null;

    function handleDragStart(e) {
      draggedItem = this;
      this.style.opacity = '0.5';
    }

    function handleDragOver(e) {
      e.preventDefault();
      this.style.borderTop = '2px solid var(--vscode-button-background)';
    }

    function handleDrop(e) {
      e.preventDefault();
      this.style.borderTop = '';
      
      if (draggedItem !== this) {
        const fromIndex = parseInt(draggedItem.dataset.index);
        const toIndex = parseInt(this.dataset.index);
        
        const newOrder = [...tracks];
        const [movedItem] = newOrder.splice(fromIndex, 1);
        newOrder.splice(toIndex, 0, movedItem);
        
        tracks = newOrder;
        renderTrackList();
        
        vscode.postMessage({
          command: 'reorderTracks',
          newOrder: tracks.map(t => t.id)
        });
      }
    }

    function handleDragEnd(e) {
      this.style.opacity = '1';
      document.querySelectorAll('.track-item').forEach(item => {
        item.style.borderTop = '';
      });
    }

    window.addEventListener('message', event => {
      const message = event.data;
      console.log('[Musiker Webview] Received message:', message);
      
      switch (message.command) {
        case 'initialState':
          console.log('[Musiker Webview] Initial state received');
          state = message.state;
          tracks = message.tracks;
          updateUI();
          renderTrackList();
          break;
        case 'playbackStateChanged':
          console.log('[Musiker Webview] Playback state changed');
          state = message.state;
          updateUI();
          break;
        case 'trackChanged':
          console.log('[Musiker Webview] Track changed');
          state.currentTrackIndex = message.index;
          updateUI();
          renderTrackList();
          break;
        case 'shuffleChanged':
          console.log('[Musiker Webview] Shuffle changed');
          state.isShuffled = message.isShuffled;
          updateUI();
          break;
        case 'loopChanged':
          console.log('[Musiker Webview] Loop changed');
          state.isLooping = message.isLooping;
          updateUI();
          break;
        default:
          console.log('[Musiker Webview] Unknown command:', message.command);
      }
    });

    // Request initial state
    vscode.postMessage({ command: 'getInitialState' });
  </script>
</body>
</html>`;
  }

  dispose() {
    this.panel?.dispose();
  }
}
