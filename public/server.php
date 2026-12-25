<?php
ini_set('display_errors', 0);
error_reporting(E_ALL);
require_once "utils.php";

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Access-Control-Allow-Methods: POST, GET, OPTIONS');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
  exit(0);
}

// always recieve json data
$request = json_decode(file_get_contents('php://input'), true);

// logIt('input ' . json_encode($request));
if (empty($request)) {
  $request = $_REQUEST;
}
handleInput($request);

function handleInput($request)
{
  if (!$request)
    return;

  if (isset($request['pid'])) {
    refreshPlayer($request['pid']);
  }

  if (isset($request['unpid'])) {
    removePlayer($request['unpid']);
    outputJson([
      'status' => 'ok', 
      'players' => getActivePlayers()
    ]);
    return;
  }

  if (!empty($request['ping'])) {
    outputJson([
      'status' => 'ok',
      'players' => getActivePlayers()
    ]);
    return;
  }


  if (!empty($request['commands']) && is_array($request['commands'])) {
    // Batched commands — array of individual cmd payloads sent by the client queue
    $processed = 0;
    $mstimestamp = round(microtime(true) * 1000);

    foreach ($request['commands'] as $cmd) {
      if (empty($cmd['cmd'])) {
        // logIt('commands batch: skipping entry with empty cmd: ' . json_encode($cmd));
        continue;
      }

      // Mirror single-cmd logic: use server microtime as base, auto-increment to avoid
      // collisions, but honour a client-supplied ts (e.g. tick boundary) when present.
      $ts = $mstimestamp++;
      if (!empty($cmd['ts'])) {
        // Keep as numeric string to avoid int-cast precision loss on large floats
        $ts = sprintf('%.0f', $cmd['ts']);
      }

      $counter = $cmd['counter'] ?? ($request['counter'] ?? '');
      $actor = $cmd['actor'] ?? '';
      $contextData = [
        'ts'      => +$ts,
        'counter' => getCounter($counter),
        'actor'   => $actor,
        'loc'     => $cmd['loc']     ?? '',
        'it'      => $cmd['it']      ?? '',
        'cmd'     => $cmd['cmd'],
      ];

      $filename = CONTEXT_DIR . "/{$ts}{$actor}" . CONTEXT_EXT;
      $written  = file_put_contents($filename, json_encode($contextData), LOCK_EX);
      // logIt('commands batch: ' . ($written !== false ? "saved $filename" : "FAILED to write $filename"));
      logIt(json_encode($contextData), '_context.log');
      if ($written !== false) $processed++;
    }

    outputJson([
      'status' => 'ok', 
      'count' => $processed, 
      'players' => getActivePlayers()
    ]);

  } else if (!empty($request['checkpw'])) {
    $id = $request['id'] ?? '';
    $pw = (string)($request['pw'] ?? '');
    if (empty($id) || $pw === '') {
      outputJson(['ok' => false, 'error' => 'Missing id or password']);
    }
    $file = pwShardFile($id);
    $shard = loadJson($file);
    if (!is_array($shard)) {
      $shard = [];
    }
    $storedHash = $shard[$id] ?? null;
    if (!$storedHash && str_starts_with($id, '_')) {
      $storedHash = $shard[substr($id, 1)] ?? null;
    }
    if ($storedHash && password_verify($pw, $storedHash)) {
      // logIt("Password verified for player {$id}");
      outputJson(['ok' => true]);
    } else {
      // logIt("Password check failed for player {$id}");
      outputJson(['ok' => false, 'error' => 'Invalid password']);
    }
  } else if (!empty($request['setpw'])) {
    $id = $request['id'] ?? '';
    $pw = (string)($request['pw'] ?? '');
    if (empty($id) || $pw === '') {
      outputJson(['ok' => false, 'error' => 'Missing id or password']);
    }
    $file = pwShardFile($id);
    $shard = loadJson($file);
    if (!is_array($shard)) {
      $shard = [];
    }
    $shard[$id] = password_hash($pw, PASSWORD_BCRYPT);
    saveJson($file, $shard);
    // logIt("Saved new password hash for player {$id} in {$file}");
    outputJson(['ok' => true]);
  } else if (isset($request['stats']) ) {
    $dbDir = DB_DIR;
    $publicDir = __DIR__;
    $classesDir = __DIR__ . '/classes';

    $totalObjects = getCounter();
    $totalDbSize = getDirFilesSize($dbDir, true);
    $totalCodeSize = getDirFilesSize($publicDir, false) + getDirFilesSize($classesDir, false);

    $totalObjects = 0;
    if (is_dir($dbDir)) {
      $entries = scandir($dbDir);
      if ($entries !== false) {
        foreach ($entries as $entry) {
          if ($entry === '.' || $entry === '..') continue;
          if (fnmatch('id*.json', $entry)) {
            $path = $dbDir . '/' . $entry;
            if (is_file($path)) {
              $idList = json_decode(file_get_contents($path), true);
              $totalObjects += count(array_keys($idList));
            }
          }
        }
      }
    }


    // open the name_P.json file to read how many players
    $playerFile = DB_DIR . '/name_P.json';
    $pnames = json_decode(file_get_contents($playerFile), true);
    $totalPlayers = count($pnames['player']);

    outputJson([
      'appName'         => APP_NAME,
      'appTitle'        => APP_TITLE,
      'appVersion'      => APP_VERSION,
      'totalObjects'    => $totalObjects,
      'totalDbSize'     => $totalDbSize,
      'totalCodeSize'   => $totalCodeSize,
      'totalPlayers'    => $totalPlayers,
    ]);
  } else if (!empty($request['cmd'])) {
    $mstimestamp = round(microtime(true) * 1000);
    $lastContext = $request['lastContext'] ?? '0';

    if (is_string($lastContext) && strlen($lastContext) >= 13) {
      $lastTs = (int) substr($lastContext, 0, 13);
      if ($mstimestamp <= $lastTs) {
        $mstimestamp = $lastTs + 1;
      }
    }

    // If the client supplies a fixed ts (tick boundary), use it for the filename
    if (!empty($request['ts'])) {
      $mstimestamp = $request['ts'];
    }

    $contextData = [
      'ts' => $mstimestamp,
      'counter' => $request['counter'],
      'actor' => $request['actor'],
      'loc' => $request['loc'],
      'it' => $request['it'] ?? '',
      'cmd' => $request['cmd'],
    ];

    $filename = CONTEXT_DIR . "/{$mstimestamp}{$request['actor']}" . CONTEXT_EXT;
    file_put_contents($filename, json_encode($contextData), LOCK_EX);
    logIt(json_encode($contextData), '_context.log');

    $autoSendNewContexts = false;
    if ($autoSendNewContexts) {
      // If we are auto sending contexts, then we don't need to wait for the next request
      // to send them, we can send them now.
      // get all new contexts we have not seen yet
      $contexts = get_new_contexts($lastContext);
      if (empty($contexts)) {
        $contexts = [$contextData];
      }
      outputJson(['contexts' => $contexts]);
    } else {
      outputJson(['status' => 'ok']);

    }

  } else if (!empty($request['lock'])) {
    // send the player ID as the lock value, we set into the lock file ?lock=wol
    // if the option is to clear then we must match the lock file contents ?lock=wol&clear=1
    $lockfile = DB_DIR . '/' . LOCK_FILE;
    if (!empty($request['clear'])) {
      $contents = file_get_contents($lockfile);
      if ($contents == $request['lock']) {
        outputJson(['status' => unlink($lockfile)]);
      }
    } else {
      if (file_exists($lockfile)) {
        // remove stale lock files > 10mins old
        $age = time() - filemtime($lockfile);
        if ($age > (10 * 60)) {
          unlink($lockfile);
        }
        outputJson(['status' => false]);
      }
      outputJson(['status' => file_put_contents($lockfile, $request['lock'], LOCK_EX) > 0]);
    }
    outputJson(['status' => 'did nothing']);
  } else if (!empty($request['batch'])) {
    $counterFile = DB_DIR . '/' . ID_COUNTER_FILE;
    if (file_exists($counterFile)) {
      $oldCounter = getCounter();
      if (isset($request['counter']) && $request['counter'] > $oldCounter) {
        setCounter($request['counter']);
      }
    } else if (isset($request['counter'])) {
      setCounter($request['counter']);
    }

    foreach ($request['batch'] as $filename => $data) {
      $file = shardName($filename);
      saveJson($file, $data);
    }
    outputJson(['ok' => true]);
  } else if (!empty($request['files'])) {
    $results = [];
    foreach ($request['files'] as $filename) {
      $file = shardName($filename);
      $results[$filename] = loadJson($file);
    }
    outputJson($results);
  } else if (!empty($request['file'])) {
    $file = shardName($request['file']);
    // logIt('read file: ' . $file);
    if (empty($request['content'])) {
      outputJson(loadJson($file));
    } else {
      $oldCounter = getCounter();
      if (isset($request['counter']) && $request['counter'] > $oldCounter) {
        setCounter($request['counter']);
      }
      saveJson($file, json_decode($request['content'], true));
      outputJson(['ok' => true]);
    }
  } else if (isset($request['lastContext'])) {
    $serverCounter = getCounter();
    outputJson(['lastContext' => get_last_context(), 'counter' => $serverCounter]);
  } else {
    $serverCounter = getCounter();
    outputJson(['counter' => $serverCounter]);
  }
}

function getCounter($newCounter = 0) {
  $counterFile = DB_DIR . '/' . ID_COUNTER_FILE;
  $counter = file_exists($counterFile) ? (int) file_get_contents($counterFile) : 1;
  if ($counter < $newCounter) {
    $counter = $newCounter;
    setCounter($counter);
  }
  return $counter;
}

function setCounter($counter)
{
  $counterFile = DB_DIR . '/' . ID_COUNTER_FILE;
  file_put_contents($counterFile, $counter, LOCK_EX);
}

/**
 * Builts a data file name based on the type and key eg index_name_8.json
 * @param {string} type
 * @param {string} key
 */
function shardName($filename)
{
  // strip off any path traversal eg ../../
  $safeName = basename($filename);
  return DB_DIR . "/{$safeName}" . DB_EXT;
}

function pwShardFile($id)
{
  $prefix = strtoupper(substr($id, 0, 2));
  return shardName("pw{$prefix}");
}

function outputJson($data)
{
  header('Content-Type: application/json');
  // logIt('output ' . json_encode($data));
  echo json_encode($data);
  exit;
}

function loadJson($file)
{
  if (!file_exists($file))
    return;
  return json_decode(file_get_contents($file), true);
}

function saveJson($file, $data)
{
  $dir = dirname($file);
  if (!is_dir($dir)) {
    @mkdir($dir, 0777, true);
  }
  // logIt('save ' . $file . ' ' . json_encode($data));
  file_put_contents($file, json_encode($data, JSON_PRETTY_PRINT), LOCK_EX);
}
