// Security rules unit specification verifying Dirty Dozen adversarial cases
export const dirtyDozenCases = [
  { id: 1, name: 'Unauthenticated read/write', path: '/users/u1/channels/ch1', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Cross-user read/write', path: '/users/u1/channels/ch1', actor: 'u2', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Unverified email write', emailVerified: false, expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Identity spoofing in payload', bodyUserId: 'victim', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Shadow field injection', extraKey: 'isAdmin', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Path ID poisoning', channelIdLen: 1500, expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Client-forged timestamp', addedAt: '2020-01-01T00:00:00Z', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Immutable field mutation', mutateKey: 'addedAt', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Invalid quality enum', selectedQuality: '8k-pirated', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Out-of-bounds concurrency', maxSimultaneousDownloads: 999, expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Oversized description DoW', descriptionLen: 1000, expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Cross-user list query', listPath: '/users/u1/channels', actor: 'u2', expected: 'PERMISSION_DENIED' },
];
