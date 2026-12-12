'use strict';
// Disposable-only bridge. No outside observation, verifier or review is accepted.
const {isDeepStrictEqual:same}=require('node:util');
const {reserveFixture}=require('./journal-v3-disposable.cjs');
const {observeInventory}=require('./journal-v3-inventory.cjs');
const {createModel}=require('./journal-v3-bundle.cjs');

function acquireFixtureReview(handle,roots,context) {
  if(arguments.length!==3) throw Error('unavailable');
  const reservation=reserveFixture(handle);
  try {
    const op=context.scope.operationId;
    const read=()=>observeInventory(handle,op);
    const initial=read();
    function verifyHold(phase) {
      if (!reservation.valid(handle)) return false;
      // Re-read after each costly capture and around the decision boundary.
      if (phase!=='acquire' && !same(initial,read())) return false;
      return reservation.valid(handle);
    }
    const session=createModel(roots,{context,inventory:initial.rows},verifyHold).acquire();
    let closed=false;
    function release() {
      if(closed) return Object.freeze({status:'stale',reason:'hold_generation'});
      closed=true;
      try { return session.release(); }
      finally { reservation.end(); }
    }
    return Object.freeze({...session,release});
  } catch(error) {
    reservation.end();
    throw error;
  }
}
module.exports=Object.freeze({acquireFixtureReview});
