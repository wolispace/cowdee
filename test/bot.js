import { App } from '../public/classes/App.js';
import { Tester } from './Tester.js';

async function runBotTest() {
  console.log('=====================================================');
  console.log('               COWDEE BOT ROAMER TEST                ');
  console.log('=====================================================\n');

  const initApp = new App({ settings: { name: 'initApp', generate: true, max: 3, noticks: true } });
  initApp.tester = new Tester(initApp);
  await initApp.tester.deleteTestFiles();
  await initApp.tester.initObjects(initApp.settings.max);
  await initApp.db.saveToDisk();
  await initApp.utils.sleep(500);

  const wolis = new App({ settings: { name: '_4', tickPeriod: 2000, noticks: true } });
  await wolis.start();
  await wolis.utils.sleep(500);

  const bots = [];
  const botIds = [];
  const startLoc = '_2';

  try {
    await wolis.player.handleFindPlayer({ playername: 'Wolis' });
    await wolis.utils.sleep(500);

    // Build some locations for the bots to travel in
    const playerCommands = `
      build a bakery
      build a post office
      build a newsagent
      build a road to a bridge
    `;
    for (const cmd of playerCommands.split('\n')) {
      if (cmd.trim()) {
        await wolis.sendCommand(cmd.trim());
        await wolis.utils.sleep(300);
      }
    }
    await wolis.db.saveToDisk();

    // Spawn 3 bots using Player.js bot flow (simulating localhost/?_9)
    for (let i = 1; i <= 15; i++) {
      const bot = new App({ settings: { name: `_bot${i}`, tickPeriod: 2000, noticks: true } });
      bot.player.isBot = true;
      bot.player.botTarget = '_9';
      await bot.start();
      await bot.utils.sleep(1000);
      await bot.db.saveToDisk();
      bots.push(bot);
    }
    await wolis.utils.sleep(1000);
    geBots(wolis);
    
    wolis.settings.noticks = false;
    wolis.initTickTimers(); 

    for (const bot of bots) {
      if (!bot.player.id) {
        throw new Error(`Bot ${bot.name} failed to get an ID`);
      }
      console.log(`# known awake bot ${bot.name} ${bot.player.id}`);
      botIds.push(bot.player.id);
      bot.settings.noticks = false;
      bot.initTickTimers();
    }

    // Track the roamer objects as App.js auto-ticks every 2 seconds
    const roamerIds = [...(await wolis.db.get('materials', 'roamer') ?? [])];
    console.log(`\nFound ${roamerIds.length} roamer objects: ${roamerIds.join(', ')}`);
    const history = Object.fromEntries(roamerIds.map(id => [id, []]));
    for (const id of roamerIds) {
      const obj = await wolis.db.getById(id);
      history[id].push(obj ? obj.loc : 'DELETED');
    }
    geBots(wolis);

    // wait for 7 ticks to pass
    for (let tick = 1; tick <= 10; tick++) {
      await wolis.utils.sleep(2100);
     geBots(wolis);
     console.log(`${wolis.name} bot.js waited 2.1sec wolis.bots`);
      for (const id of roamerIds) {
        const updated = await wolis.db.getById(id);
        history[id].push(updated ? `loc:${updated.loc} step:${updated.steps}` : 'DELETED');
      }
    }

    console.log('\n-----------------------------------------------------');
    console.log('BOT MOVEMENT TRACKING (6 auto-ticks):');
    console.log('-----------------------------------------------------');
    for (const id of roamerIds) {
      console.log(`  ${id}: ${history[id].join(' -> ')}`);
    }

    console.log('\n=====================================================');
    console.log('             ALL BOT TESTS PASSED!                   ');
    console.log('=====================================================\n');
  } finally {
    geBots(wolis);
    await wolis.db.saveToDisk();
    wolis.sse.close();
    for (const bot of bots) {
      bot.sse?.close();
    }
  }

  process.exit(0);
}

function geBots(app) {
  const bots = JSON.stringify(app.db.memory?.bot?.__?.__);
  const roamers = JSON.stringify(app.db.memory?.materials?._R?.roamer);
  console.log(`${app.name} ^^^ memory bot.__.__=${bots} materials._R.roamers=${roamers}`);
}

runBotTest().catch(err => {
  console.error('Error during bot test:', err);
  process.exit(1);
});
