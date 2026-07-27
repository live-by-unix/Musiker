import * as vscode from 'vscode';
import { PlaybackManager } from './playbackManager';

export class StatusBarManager implements vscode.Disposable {
  private playPauseItem: vscode.StatusBarItem;
  private trackManagerItem: vscode.StatusBarItem;
  private playbackManager?: PlaybackManager;

  constructor(private context: vscode.ExtensionContext) {
    // Play/Pause button
    this.playPauseItem = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Right,
      100
    );
    this.playPauseItem.text = '$(music) Musiker';
    this.playPauseItem.tooltip = 'Click to play/pause';
    this.playPauseItem.command = 'musiker.togglePlayPause';
    this.playPauseItem.show();

    // Track Manager button
    this.trackManagerItem = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Right,
      99
    );
    this.trackManagerItem.text = '$(list-ordered) Track Manager';
    this.trackManagerItem.tooltip = 'Open Track Manager';
    this.trackManagerItem.command = 'musiker.openTrackSync';
    this.trackManagerItem.show();
  }

  public setPlaybackManager(manager: PlaybackManager) {
    this.playbackManager = manager;
  }

  public updatePlaying(isPlaying: boolean, trackName?: string) {
    if (isPlaying) {
      this.playPauseItem.text = `$(music) ${trackName || 'Playing'}`;
      this.playPauseItem.tooltip = trackName ? `Now Playing: ${trackName}` : 'Now Playing';
      this.playPauseItem.backgroundColor = new vscode.ThemeColor('statusBarItem.prominentBackground');
    } else {
      this.playPauseItem.text = '$(music) Musiker';
      this.playPauseItem.tooltip = 'Click to play/pause';
      this.playPauseItem.backgroundColor = undefined;
    }
  }

  public updateWaveform(active: boolean) {
    if (active) {
      this.playPauseItem.text = '$(pulse) $(music) Playing';
    } else {
      this.updatePlaying(false);
    }
  }

  dispose() {
    this.playPauseItem.dispose();
    this.trackManagerItem.dispose();
  }
}
