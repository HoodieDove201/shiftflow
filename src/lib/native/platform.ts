import { Capacitor, registerPlugin } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import { StatusBar, Style } from '@capacitor/status-bar';
import type { ThemeMode } from '../../types/models';

export interface GoogleDriveAuthResult {
  accessToken: string;
  expiresIn?: number;
}

export interface GoogleDriveAuthPlugin {
  authorize(options?: {
    interactive?: boolean;
    loginHint?: string;
  }): Promise<GoogleDriveAuthResult>;
  clearToken(options?: { token?: string }): Promise<{ ok: boolean }>;
}

export const GoogleDriveAuth = registerPlugin<GoogleDriveAuthPlugin>('GoogleDriveAuth');

export function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export async function syncNativeStatusBar(theme: ThemeMode): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    if (theme === 'dark') {
      await StatusBar.setBackgroundColor({ color: '#000000' });
      // In @capacitor/status-bar, Style.Dark means light icons on dark background
      await StatusBar.setStyle({ style: Style.Dark });
    } else {
      await StatusBar.setBackgroundColor({ color: '#F4F4F6' });
      // Style.Light means dark icons on light background
      await StatusBar.setStyle({ style: Style.Light });
    }
  } catch {
    // Ignore on platforms where StatusBar API is unavailable
  }
}

export function triggerLightHaptic(): void {
  if (!isNativePlatform()) return;
  void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
}

export async function shareShiftText(title: string, text: string): Promise<boolean> {
  if (!isNativePlatform()) return false;
  try {
    await Share.share({ title, text });
    return true;
  } catch {
    return false;
  }
}
