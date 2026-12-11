import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { isValidAudioLanguage } from '../constants/languages';
import type {
  Channel,
  DownloadSettings,
  VideoComment,
  VideoInteraction,
  VideoQuality,
} from '../types/reels';

const ALLOWED_QUALITIES: VideoQuality[] = ['144p', '240p', '360p', '480p', 'original'];
const ALLOWED_SOURCE_TYPES = ['studio', 'peertube', 'archive', 'rss', 'direct'] as const;

export async function syncUserProfileToFirestore(user: User): Promise<void> {
  if (!navigator.onLine) return;
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: (user.displayName || 'Creator').slice(0, 100),
        photoURL: (user.photoURL || '').slice(0, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: (user.displayName || 'Creator').slice(0, 100),
        photoURL: (user.photoURL || '').slice(0, 500),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncSettingsToFirestore(uid: string, settings: DownloadSettings): Promise<void> {
  if (!navigator.onLine) return;
  const path = `users/${uid}/preferences/settings`;
  const defaultQuality: VideoQuality = ALLOWED_QUALITIES.includes(settings.defaultQuality)
    ? settings.defaultQuality
    : '360p';
  const preferredLanguage = isValidAudioLanguage(settings.preferredLanguage)
    ? settings.preferredLanguage
    : 'en';
  try {
    await setDoc(doc(db, 'users', uid, 'preferences', 'settings'), {
      userId: uid,
      autoDownload: Boolean(settings.autoDownload),
      downloadAllChannels: Boolean(settings.downloadAllChannels),
      autoDownloadNewVideos: Boolean(settings.autoDownloadNewVideos),
      wifiOnly: Boolean(settings.wifiOnly),
      allowMobileData: Boolean(settings.allowMobileData),
      maxStorageMb: Math.min(102400, Math.max(500, Math.round(settings.maxStorageMb || 4096))),
      defaultQuality,
      preferredLanguage,
      lowDataMode: Boolean(settings.lowDataMode),
      maxSimultaneousDownloads: Math.min(
        6,
        Math.max(1, Math.round(settings.maxSimultaneousDownloads || 3))
      ),
      autoRetry: Boolean(settings.autoRetry),
      pauseOnLowBattery: Boolean(settings.pauseOnLowBattery),
      pauseOnLowStorage: Boolean(settings.pauseOnLowStorage),
      offlineMode: Boolean(settings.offlineMode),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncChannelToFirestore(uid: string, channel: Channel): Promise<void> {
  if (!navigator.onLine) return;
  const safeId = channel.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || 'channel';
  const path = `users/${uid}/channels/${safeId}`;
  const ref = doc(db, 'users', uid, 'channels', safeId);
  const selectedQuality: VideoQuality = ALLOWED_QUALITIES.includes(channel.selectedQuality)
    ? channel.selectedQuality
    : '360p';
  const sourceType = (ALLOWED_SOURCE_TYPES as readonly string[]).includes(channel.sourceType)
    ? channel.sourceType
    : 'studio';
  const totalAvailableCount = Math.min(
    1000000,
    Math.max(0, Math.round(Number.isFinite(channel.totalAvailableCount) ? channel.totalAvailableCount : 0))
  );
  const selectedQuantity = Math.min(
    1000000,
    Math.max(0, Math.round(Number.isFinite(channel.selectedQuantity) ? channel.selectedQuantity : 0))
  );
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        userId: uid,
        channelId: safeId,
        name: (channel.name || 'Channel').slice(0, 120),
        handle: (channel.handle || `@${safeId}`).slice(0, 80),
        sourceUrl: (channel.sourceUrl || safeId).slice(0, 500),
        sourceType,
        avatarUrl: (channel.avatarUrl || '').slice(0, 500),
        description: (channel.description || '').slice(0, 500),
        totalAvailableCount,
        selectedQuantity,
        selectedQuality,
        addedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: (channel.name || 'Channel').slice(0, 120),
        avatarUrl: (channel.avatarUrl || '').slice(0, 500),
        description: (channel.description || '').slice(0, 500),
        totalAvailableCount,
        selectedQuantity,
        selectedQuality,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function removeChannelFromFirestore(uid: string, channelId: string): Promise<void> {
  if (!navigator.onLine) return;
  const safeId = channelId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const path = `users/${uid}/channels/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'channels', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncInteractionToFirestore(
  uid: string,
  interaction: VideoInteraction
): Promise<void> {
  if (!navigator.onLine) return;
  const safeVideoId = interaction.videoId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const safeChannelId = interaction.channelId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const path = `users/${uid}/videoInteractions/${safeVideoId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'videoInteractions', safeVideoId), {
      userId: uid,
      videoId: safeVideoId,
      channelId: safeChannelId,
      liked: Boolean(interaction.liked),
      favorited: Boolean(interaction.favorited),
      watchProgressSec: Math.min(86400, Math.max(0, Math.round(interaction.watchProgressSec || 0))),
      lastWatchedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncCommentToFirestore(uid: string, comment: VideoComment): Promise<void> {
  if (!navigator.onLine) return;
  const safeCommentId = comment.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const safeVideoId = comment.videoId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const path = `users/${uid}/comments/${safeCommentId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'comments', safeCommentId), {
      userId: uid,
      videoId: safeVideoId,
      authorName: comment.authorName.slice(0, 80),
      text: comment.text.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchUserChannelsFromFirestore(uid: string): Promise<Array<Partial<Channel>>> {
  if (!navigator.onLine) return [];
  const path = `users/${uid}/channels`;
  try {
    const q = query(collection(db, 'users', uid, 'channels'), where('userId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: data.channelId,
        name: data.name,
        handle: data.handle,
        sourceUrl: data.sourceUrl,
        sourceType: data.sourceType,
        avatarUrl: data.avatarUrl,
        description: data.description,
        totalAvailableCount: data.totalAvailableCount,
        selectedQuantity: data.selectedQuantity,
        selectedQuality: data.selectedQuality,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchUserSettingsFromFirestore(
  uid: string
): Promise<Partial<DownloadSettings> | null> {
  if (!navigator.onLine) return null;
  const path = `users/${uid}/preferences/settings`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'preferences', 'settings'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      autoDownload: d.autoDownload,
      downloadAllChannels: d.downloadAllChannels,
      autoDownloadNewVideos: d.autoDownloadNewVideos,
      wifiOnly: d.wifiOnly,
      allowMobileData: d.allowMobileData,
      maxStorageMb: d.maxStorageMb,
      defaultQuality: d.defaultQuality,
      preferredLanguage: d.preferredLanguage,
      lowDataMode: d.lowDataMode,
      maxSimultaneousDownloads: d.maxSimultaneousDownloads,
      autoRetry: d.autoRetry,
      pauseOnLowBattery: d.pauseOnLowBattery,
      pauseOnLowStorage: d.pauseOnLowStorage,
      offlineMode: d.offlineMode,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function fetchRecentInteractionsFromFirestore(uid: string) {
  if (!navigator.onLine) return [];
  const path = `users/${uid}/videoInteractions`;
  try {
    const q = query(
      collection(db, 'users', uid, 'videoInteractions'),
      where('userId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}
