import assert from 'node:assert/strict';
import test from 'node:test';
import { authenticateOwner, createSession, deleteSession, LoginLimitError, setOwnerPassword, validSession, verifyOwnerPassword,changeOwnerPassword } from './auth.ts';
import { openDatabase } from './db.ts';

test('owner password is salted, verifiable and cannot be initialized twice', async () => {
  const db = openDatabase(':memory:');
  await assert.rejects(setOwnerPassword(db, 'short'), /12 characters/);
  await setOwnerPassword(db, 'a long local owner password');
  assert.equal(await verifyOwnerPassword(db, 'a long local owner password'), true);
  assert.equal(await verifyOwnerPassword(db, 'incorrect password'), false);
  await assert.rejects(setOwnerPassword(db, 'a second long password'), /already set up/);
  db.close();
});

test('owner sessions expire when removed', () => {
  const token = createSession();
  assert.equal(validSession(token), true);
  deleteSession(token);
  assert.equal(validSession(token), false);
});

test('concurrent sign-in requests cannot skip the owner password cooldown', async () => {
  const db = openDatabase(':memory:');
  const password = 'Fictional owner sign-in password';
  const address = 'concurrent-login-test';
  const now = 100_000;
  try {
    await setOwnerPassword(db, password);
    const first = authenticateOwner(db, address, 'wrong password', '', now);
    await assert.rejects(authenticateOwner(db, address, password, '', now),
      error => error instanceof LoginLimitError && /already being checked/.test(error.message));
    assert.equal(await first, false);
    for (let attempt = 0; attempt < 4; attempt++) {
      assert.equal(await authenticateOwner(db, address, 'wrong password', '', now), false);
    }
    await assert.rejects(authenticateOwner(db, address, password, '', now + 59_999),
      error => error instanceof LoginLimitError && /Wait one minute/.test(error.message));
    assert.equal(await authenticateOwner(db, address, password, '', now + 60_000), true);
  } finally {
    db.close();
  }
});
test('password change revokes prior sessions and leaves only the new password usable',async()=>{const db=openDatabase(':memory:');try{await setOwnerPassword(db,'Original owner password QA');const token=createSession();await assert.rejects(changeOwnerPassword(db,'wrong password','Replacement password QA'),/incorrect/);assert.equal(validSession(token),true);await changeOwnerPassword(db,'Original owner password QA','Replacement password QA');assert.equal(validSession(token),false);assert.equal(await verifyOwnerPassword(db,'Original owner password QA'),false);assert.equal(await verifyOwnerPassword(db,'Replacement password QA'),true);assert.equal(await verifyOwnerPassword(db,'x'.repeat(1025)),false);}finally{db.close();}});
