import assert from 'assert';
import { App } from '../public/classes/App.js';
import { Context } from '../public/classes/Context.js';
import { Cowmands } from '../public/classes/Cowmands.js';
import { Tester } from './Tester.js';

async function runListTest() {
  console.log('=====================================================');
  console.log('               COWDEE LIST TEST                      ');
  console.log('=====================================================\n');

  const initApp = new App({ settings: { name: 'initApp', generate: true, max: 3 } });
  initApp.tester = new Tester(initApp);
  await initApp.tester.deleteTestFiles();
  await initApp.tester.initObjects(initApp.settings.max);
  await initApp.db.saveToDisk();
  await initApp.utils.sleep(500);

  const startLoc = '_2';
  const wolisId = '_4';

  const obj = {
    id: initApp.id.new(),
    class: 'bobble',
    qty: 1,
    owner: wolisId,
    loc: startLoc,
    color: 'random',
    lock: 1,
    info: 'Test lists',
    code: `if target of push then iwaspushed;
    ##iwaspushed: loop paste "line one";
    save log;`,
  };
  await initApp.db.save(obj);
  await initApp.db.saveToDisk();

  const wolis = new App({ settings: { name: wolisId } });
  await wolis.start();
  await wolis.utils.sleep(500);

  const bobble = await wolis.db.findFirstInLoc('bobble', startLoc);
  const bobbleId = bobble?.id;
  assert(bobbleId, 'bobble should exist in startLoc');

  try {
    await wolis.player.handleFindPlayer({ playername: 'Wolis' });
    await wolis.utils.sleep(500);

    // Use a context with bobble as actor to test all load/save/loop cowmands
    const ctx = new Context(wolis);
    ctx.actor = bobbleId;
    ctx.list = [];
    ctx.listpointer = 0;
    ctx.listitem = '';
    const cowmands = new Cowmands(wolis, ctx);
    const exec = (cmd) => {
      const idx = cmd.indexOf(' ');
      const name = idx === -1 ? cmd : cmd.slice(0, idx);
      const rest = idx === -1 ? '' : cmd.slice(idx + 1);
      return cowmands.statementList[name](rest);
    };

    // 1. loop paste + save (creates new 'log' object inside bobble)
    await exec('loop paste "line one"');
    assert.deepStrictEqual(ctx.list, ['line one']);
    assert.strictEqual(ctx.listpointer, 0);
    assert.strictEqual(ctx.listitem, 'line one');

    await exec('loop paste "line two"');
    await exec('loop paste "line three"');
    assert.deepStrictEqual(ctx.list, ['line one', 'line two', 'line three']);

    await exec('save log');
    const logObj = await wolis.db.findFirstInLoc('log', bobbleId);
    assert(logObj, 'save log should create a log object inside bobble');
    assert.strictEqual(logObj.info, 'line one\nline two\nline three');
    console.log('PASS: loop paste & save (new object)');

    // 2. load
    ctx.list = [];
    ctx.listpointer = 99;
    ctx.listitem = '';
    await exec('load log');
    assert.deepStrictEqual(ctx.list, ['line one', 'line two', 'line three']);
    assert.strictEqual(ctx.listpointer, 0);
    assert.strictEqual(ctx.listitem, 'line one');
    console.log('PASS: load');

    // 3. loop {number}
    await exec('loop 2');
    assert.strictEqual(ctx.listpointer, 2);
    assert.strictEqual(ctx.listitem, 'line three');
    console.log('PASS: loop {number}');

    // 4. loop incr / increment (with wrap-around)
    await exec('loop 0');
    await exec('loop incr');
    assert.strictEqual(ctx.listpointer, 1);
    assert.strictEqual(ctx.listitem, 'line two');

    await exec('loop increment');
    assert.strictEqual(ctx.listpointer, 2);
    assert.strictEqual(ctx.listitem, 'line three');

    await exec('loop incr');
    assert.strictEqual(ctx.listpointer, 0);
    assert.strictEqual(ctx.listitem, 'line one');
    console.log('PASS: loop incr / increment (with wrap-around)');

    // 5. loop random
    await exec('loop random');
    assert(ctx.listpointer >= 0 && ctx.listpointer < ctx.list.length, 'random pointer in range');
    assert.strictEqual(ctx.listitem, ctx.list[ctx.listpointer]);
    console.log('PASS: loop random');

    // 6. loop shift
    await exec('loop shift');
    assert.strictEqual(ctx.listitem, 'line one');
    assert.strictEqual(ctx.listpointer, 0);
    assert.deepStrictEqual(ctx.list, ['line two', 'line three']);
    console.log('PASS: loop shift');

    // 7. loop cut "phrase"
    await exec('loop paste "spiky cat"');
    await exec('loop paste "fluffy dog"');
    await exec('loop paste "spiky dog"');
    await exec('loop cut "spiky"');
    assert.deepStrictEqual(ctx.list, ['line two', 'line three', 'fluffy dog']);
    assert.strictEqual(ctx.listpointer, 0);
    assert.strictEqual(ctx.listitem, 'line two');
    console.log('PASS: loop cut');

    // 8. save (overwrite existing log object)
    await exec('save log');
    const updatedLog = await wolis.db.findFirstInLoc('log', bobbleId);
    assert.strictEqual(updatedLog.info, 'line two\nline three\nfluffy dog');
    console.log('PASS: save (existing object)');

    console.log('\n=====================================================');
    console.log('             ALL LIST TESTS PASSED!                   ');
    console.log('=====================================================\n');
  } finally {
    await wolis.db.saveToDisk();
    wolis.sse.close();
  }

  process.exit(0);
}

runListTest().catch(err => {
  console.error('Error during lists test:', err);
  process.exit(1);
});
