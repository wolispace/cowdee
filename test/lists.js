import assert from 'assert';
import { App } from '../public/classes/App.js';
import { Tester } from './Tester.js';

async function runListTest() {
  console.log('=====================================================');
  console.log('               COWDEE LIST TEST                      ');
  console.log('=====================================================\n');

  const initApp = new App({ settings: { name: 'initApp', generate: true, max: 3 } });
  initApp.tester = new Tester(initApp);
  await initApp.tester.deleteTestFiles();
  await initApp.tester.initObjects(initApp.settings.max);

  const startLoc = '_2';
  const wolisId = '_4';

  const bobble = {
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
  await initApp.db.save(bobble);
  await initApp.db.saveToDisk();
  await initApp.utils.sleep(1000);

  const wolis = new App({ settings: { name: wolisId } });
  await wolis.start();
  await wolis.utils.sleep(500);
  await wolis.player.handleFindPlayer({ playername: 'Wolis' });
  await wolis.utils.sleep(500);


  try {
    const bobbleObj = await wolis.db.findFirstInLoc('bobble', startLoc);
    const bobbleId = bobbleObj?.id;
    assert(bobbleId, 'bobble should exist in startLoc');

    const tests = [
      {
        name: 'loop paste & save (new object)',
        code: `if target of push then iwaspushed;
        ##iwaspushed: loop paste "line one";
        save log;`,
        target: 'log',
        expected: 'line one',
      },
      {
        name: 'load, loop paste & save (existing object)',
        code: `if target of push then iwaspushed;
        ##iwaspushed: load log;
        loop paste "line two";
        loop paste "line three";
        save log;`,
        target: 'log',
        expected: 'line one\nline two\nline three',
      },
      {
        name: 'loop {number}',
        code: `if target of push then iwaspushed;
        ##iwaspushed: load log;
        loop 2;
        set $actor's info = $listitem;`,
        target: 'bobble',
        expected: 'line three',
      },
      {
        name: 'loop incr',
        code: `if target of push then iwaspushed;
        ##iwaspushed: load log;
        loop 0;
        loop incr;
        set $actor's info = $listitem;`,
        target: 'bobble',
        expected: 'line two',
      },
      {
        name: 'loop increment (wrap-around)',
        code: `if target of push then iwaspushed;
        ##iwaspushed: load log;
        loop 2;
        loop increment;
        set $actor's info = $listitem;`,
        target: 'bobble',
        expected: 'line one',
      },
      {
        name: 'loop random',
        code: `if target of push then iwaspushed;
        ##iwaspushed: load log;
        loop random;
        set $actor's info = $listitem;`,
        target: 'bobbleIn',
        expected: ['line one', 'line two', 'line three'],
      },
      {
        name: 'loop shift (listitem)',
        code: `if target of push then iwaspushed;
        ##iwaspushed: load log;
        loop shift;
        set $actor's info = $listitem;
        save log;`,
        target: 'bobble',
        expected: 'line one',
      },
      {
        name: 'loop shift (remaining log)',
        code: `if target of push then iwaspushed;
        ##iwaspushed: load log;
        save log;`,
        target: 'log',
        expected: 'line two\nline three',
      },
      {
        name: 'loop cut',
        code: `if target of push then iwaspushed;
        ##iwaspushed: load log;
        loop paste "spiky cat";
        loop paste "fluffy dog";
        loop paste "spiky dog";
        loop cut "spiky";
        save log;`,
        target: 'log',
        expected: 'line two\nline three\nfluffy dog',
      },
      {
        name: 'loop exec',
        code: `if target of push then iwaspushed;
        ##iwaspushed:
        loop paste "say Let me make a mouse for you";
        loop paste "create a small mouse";
        loop paste "point at mouse";
        save log;
        loop exec;`,
        target: '',
        expected: '',
      },
      {
        name: 'loop runsub',
        code: `if target of push then iwaspushed;
        ##iwaspushed:
        loop paste "line one";
        loop paste "line two";
        save log;
        loop runsub thinkit;
        ##thinkit: say think "[$actor] thinks $listitem"`,
        target: '',
        expected: '',
      },

    ];

    for (const test of tests) {
      console.log(`\n--- ${test.name}`);
      const oldObj = { ...bobble };
      bobble.code = test.code;
      await wolis.db.save(bobble, oldObj);
      await wolis.utils.sleep(300);

      await wolis.sendCommand('push bobble');
      await wolis.utils.sleep(1000);

      const currentBobble = await wolis.db.findFirstInLoc('bobble', startLoc);
      if (test.target === 'bobble') {
        assert.strictEqual(currentBobble.info, test.expected, test.name);
      } else if (test.target === 'bobbleIn') {
        assert(test.expected.includes(currentBobble.info), `${test.name}: got ${currentBobble.info}`);
      } else if (test.target === 'log') {
        const logObj = await wolis.db.findFirstInLoc('log', bobbleId);
        assert(logObj, `${test.name}: log object should exist`);
        assert.strictEqual(logObj.info, test.expected, test.name);
      }
      console.log(`PASS: ${test.name}`);
    }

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
