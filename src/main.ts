import { accountApi, startAccount } from './account';
import { startInbox } from './inbox';

Object.assign(window, { empreinAccount: accountApi });
window.dispatchEvent(new Event('emprein:ready'));
startInbox();
startAccount();
