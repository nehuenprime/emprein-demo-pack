import { startNotifications } from "./notifications";
import { startConnections } from './connections';
import { startPhotos } from './photos';
import { startDiscovery } from './discovery';
import { accountApi, startAccount } from './account';
import { startInbox } from './inbox';

Object.assign(window, { empreinAccount: accountApi });
window.dispatchEvent(new Event('emprein:ready'));
// Los componentes opcionales no deben impedir que se recupere la sesión.
for (const init of [startPhotos, startInbox, startDiscovery, startConnections, startNotifications]) {
    try { init(); }
    catch (error) { console.error('Emprein: error al iniciar un componente', error); }
}
startAccount();
