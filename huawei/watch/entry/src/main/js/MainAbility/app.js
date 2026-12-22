import store from './common/store.js';

export default {
  store: store,
  onCreate: function () { store.load(); },
  onDestroy: function () { store.flush(); }
};
