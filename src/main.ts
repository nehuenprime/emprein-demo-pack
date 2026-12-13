import { startConnections } from './connections';
import { startPhotos } from './photos';
import { startDiscovery } from './discovery';
import { accountApi, startAccount } from './account';
import { startInbox } from './inbox';

Object.assign(window, { empreinAccount: accountApi });
window.dispatchEvent(new Event('emprein:ready'));
startPhotos();
startInbox();
startDiscovery();
startConnections();
startAccount();
