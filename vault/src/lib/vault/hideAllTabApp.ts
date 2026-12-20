import rootScope from '@lib/rootScope';
import {getCurrentAccount} from '@lib/accounts/getCurrentAccount';
import {hideAllTab} from './hideAllTab';

if(typeof window !== 'undefined') {
  hideAllTab.load(getCurrentAccount());
}

rootScope.addEventListener('account_switched', ({to}) => hideAllTab.load(to));

export {hideAllTab};
