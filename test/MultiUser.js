import { App } from '../public/classes/App.js';
import { Tester } from './Tester.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function runMultiUserSimulation() {
  console.log('=====================================================');
  console.log('       COWDEE MULTI-USER REAL-APP TEST               ');
  console.log('=====================================================\n');

  // 1. Initialize DB fixtures
  const initApp = new App({ settings: { name: 'initApp', generate: true, max: 3 } });
  initApp.tester = new Tester(initApp);
  await initApp.tester.deleteTestFiles();
  await initApp.tester.initObjects(initApp.settings.max);
  console.log(`✔ Initialized test database fixtures. DB Counter: ${initApp.id.counter}\n`);


  const startingLocId = '_2';
  const libraryId = '_3';
  let objId = initApp.id.new();
  let obj = {
    id: objId,
    class: 'player',
    name: 'Test1',
    qty: 1,
    owner: objId,
    loc: startingLocId,
    color: 'yellow',
    lock: 1,
    pw: "$2b$10$KrEhOb\/LpXNnqimUWwfKdO\/IITbgYbtImzEHQQZ\/a5OV\/VjoDU.3q",
  };
  await initApp.db.save(obj);

  let test2Id = initApp.id.new();
  const test2Obj = {... obj};
  test2Obj.name = 'Test2';
  test2Obj.loc = libraryId;
  test2Obj.id = test2Id;
  test2Obj.owner = test2Id;
  await initApp.db.save(test2Obj);

  await initApp.db.saveToDisk();
  await initApp.utils.sleep(1000);
  console.log(`✔ Initialized test database fixtures. DB Counter: ${initApp.id.counter}\n`);

  // 2. Create 3 independent real App instances and connect to SSE / Server
  const wolis = new App({ settings: { name: '_4' } });
  const test1 = new App({ settings: { name: '_test1' } });
  const test2 = new App({ settings: { name: '_test2' } });

  await wolis.start();
  await test1.start();
  await test2.start();

  // Allow initial SSE handshake
  await initApp.utils.sleep(1000);

  let bot;
  try {
    // 3. Log in players and verify player info & storage records
    console.log('-----------------------------------------------------');
    console.log('TEST 1: Player login and storage records');
    console.log('-----------------------------------------------------');
    await wolis.player.handleFindPlayer({ playername: 'Wolis' });
    await test1.player.handleFindPlayer({ playername: 'Test1' });
    await test2.player.handleFindPlayer({ playername: 'Test2' });

    console.log(`   Wolis logged in: ID="${wolis.player.id}", Loc="${wolis.player.loc}"`);
    console.log(`   Bob logged in:   ID="${test1.player.id}", Loc="${test1.player.loc}"`);
    console.log(`   Jane logged in:  ID="${test2.player.id}", Loc="${test2.player.loc}"`);

    // Verify storage records for each player
    const wolisStoredInfo = JSON.parse(wolis.storage.getItem('player__4'));
    // const test1StoredInfo = JSON.parse(test1.storage.getItem('player__test1'));
    console.log('   Wolis stored info in storage:', wolisStoredInfo);
//    console.log('   Bob stored info in storage:  ', test1StoredInfo);
    // if (wolisStoredInfo.id !== '_wol' || test1StoredInfo.id !== '_test1') {
    //   throw new Error('FAILED: Stored player records invalid!');
    // }

    // 5. Test Object creation & replication across clients over SSE
    const newObjName = 'pig';
    console.log('\n-----------------------------------------------------');
    console.log(`TEST 3: Bob creates a pink ${newObjName} in Room ${startingLocId}`);
    console.log('-----------------------------------------------------');
    await test1.sendCommand(`create a pink ${newObjName}`);

    // Wait for SSE broadcast across network/server
    await initApp.utils.sleep(2000);
    console.log('test1 name _P', test1.db.memory.name._P);
    console.log('wolis name _P', wolis.db.memory.name._P);
    console.log('test2 name _P', test2.db.memory.name._P);


    const newObjInBobDB = await test1.db.findByNameInLoc(newObjName, '_2');
    const newObjInWolisDB = await wolis.db.findByNameInLoc(newObjName, '_2');
    const decodedBobId = newObjInBobDB ? test1.id.decodeInt(newObjInBobDB) : -1;
    const decodedWolisId = newObjInWolisDB ? wolis.id.decodeInt(newObjInWolisDB) : -1;

    console.log(`   newObj in Bob's local DB:   ${newObjInBobDB ? 'YES (ID: ' + newObjInBobDB + ', Decoded: ' + decodedBobId + ')' : 'NO'}`);
    console.log(`   newObj in Wolis's local DB: ${newObjInWolisDB ? 'YES (ID: ' + newObjInWolisDB + ', Decoded: ' + decodedWolisId + ')' : 'NO'}`);

    if (!newObjInBobDB || !newObjInWolisDB) {
      throw new Error('FAILED: Created newObj was not replicated to local DBs!');
    }

    if (decodedBobId < 23) {
      throw new Error(`FAILED: Expected new object ID to be over 23, but got ID "${newObjInBobDB}" (Decoded: ${decodedBobId})`);
    }

    await wolis.sendCommands(`create a red bus. get it. drop it`);
    await test1.sendCommands(`get the bus. drop the bus`);
    await wolis.sendCommands(`paint it dodgerblue. create a green frog`);
    await test1.sendCommands(`put the frog on the bus. pose it as sitting`);

    // Wait for SSE broadcast
    await initApp.utils.sleep(600);
    await wolis.sendCommand(`look`);
    console.log('   Wolis heard:', wolis.ui.messages[wolis.ui.messages.length - 1]);
    await wolis.sendCommands(`get the frog. build a shed. create 3 white cups`);
    await test1.sendCommands(`get the cups`);
    // Wait for SSE broadcast
    await initApp.utils.sleep(600);
    await wolis.sendCommand(`look`);
    console.log('   Wolis heard:', wolis.ui.messages[wolis.ui.messages.length - 1]);

    await wolis.sendCommand(`go shed`);
    await initApp.utils.sleep(600);
    console.log(`wolis is now in `, wolis.player.loc);
    await wolis.sendCommand(`drop the frog`);

    if (wolis.player.loc === '_2') {
      throw new Error(`FAILED: Expected wolis to be in new location not in _2 starting location`);
    }

    // 6. Test Chat & Spatial Filtering over SSE
    console.log('\n-----------------------------------------------------');
    console.log('TEST 4: Spatial Chat & Message Filtering');
    console.log('-----------------------------------------------------');
    const test2MsgCountBefore = test2.ui.messages.length;

    await test1.sendCommand(`say hello Wolis in the house`);

    // Wait for SSE broadcast
    await initApp.utils.sleep(600);

    console.log('   Wolis heard:', wolis.ui.messages[wolis.ui.messages.length - 1]);
    const test2MsgCountAfter = test2.ui.messages.length;
    console.log(`   Jane (in Library loc 3) received new messages: ${test2MsgCountAfter - test2MsgCountBefore} (Expected: 0)`);

    if (test2MsgCountAfter !== test2MsgCountBefore) {
      throw new Error('FAILED: Jane received message from another room!');
    }


    // Simulate a bot visiting https://localhost?_9 (_9 = the sign in the Old village, _t = the frog)
    const targetId = '_9';
    bot = new App({ settings: { name: '_bot' } });
    bot.player.isBot = true;
    bot.player.botTarget = targetId;
    await bot.start();
    await bot.utils.sleep(1000);

    // bot.player.load() calls welcome() → sendWakeCmd() → wakePlayer() → 'read _9'
    await bot.player.load();
    await bot.utils.sleep(1000);

    const botLastMsg = bot.ui.messages[bot.ui.messages.length - 1];
    console.log('Bot last message:', botLastMsg?.substr(0, 100) + '...');
    const wolisLastMsg = wolis.ui.messages[wolis.ui.messages.length - 1];
    const test2LastMsg = test2.ui.messages[test2.ui.messages.length - 1];
    if (botLastMsg === wolisLastMsg || botLastMsg === test2LastMsg) {
      throw new Error('FAILED: Bot message shown to other players!');
    }

    console.log('\n=====================================================');
    console.log('           ALL MULTI-USER TESTS PASSED!              ');
    console.log('=====================================================\n');
  } finally {
    await wolis.db.saveToDisk();
    // Close SSE streams cleanly so process can exit
    wolis.sse.close();
    test1.sse.close();
    test2.sse.close();
    bot?.sse.close();
  }
  await initApp.tester.deleteTestContexts();
  await initApp.tester.deleteTestLogs();
  process.exit(0);
}

runMultiUserSimulation().catch(err => {
  console.error('Error during simulation:', err);
  process.exit(1);
});

