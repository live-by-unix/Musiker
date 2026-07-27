import * as vscode from 'vscode';
import { PlaybackManager } from './playbackManager';

export class LockInMode {
  private originalTheme?: string;
  private isActive: boolean = false;

  constructor(
    private context: vscode.ExtensionContext,
    private playbackManager: PlaybackManager
  ) {
    this.loadSettings();
  }

  private async loadSettings() {
    const settings = this.context.globalState.get('musiker.lockInMode', {
      enabled: true,
      themeShift: true
    });
  }

  public async activate() {
    if (this.isActive) return;

    const config = vscode.workspace.getConfiguration('musiker');
    const themeShiftEnabled = config.get('lockInMode.themeShift', true);

    if (themeShiftEnabled) {
      this.originalTheme = vscode.workspace.getConfiguration('workbench').get('colorTheme');
      
      // Apply a subtle theme shift for focus
      const focusThemes = [
        'Default Dark+',
        'Monokai',
        'One Dark Pro',
        'Dracula'
      ];
      
      const currentTheme = this.originalTheme || 'Default Dark+';
      const focusTheme = focusThemes.find(t => t !== currentTheme) || 'Default Dark+';
      
      try {
        await vscode.workspace.getConfiguration('workbench').update(
          'colorTheme',
          focusTheme,
          vscode.ConfigurationTarget.Global
        );
      } catch (error) {
        // Theme might not be installed, just continue
        console.log('Could not change theme:', error);
      }
    }

    this.isActive = true;
  }

  public async deactivate() {
    if (!this.isActive) return;

    if (this.originalTheme) {
      try {
        await vscode.workspace.getConfiguration('workbench').update(
          'colorTheme',
          this.originalTheme,
          vscode.ConfigurationTarget.Global
        );
      } catch (error) {
        console.log('Could not restore theme:', error);
      }
    }

    this.isActive = false;
  }

  public async toggle() {
    if (this.isActive) {
      await this.deactivate();
    } else {
      await this.activate();
    }
  }

  public getActive(): boolean {
    return this.isActive;
  }

  dispose() {
    // Cleanup if needed
  }
}
