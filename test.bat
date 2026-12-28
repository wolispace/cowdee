call prep
where node
node --version
if exist _storage\local.sqlite del _storage\local.sqlite
:: node --inspect ... for vscode debugging
node -r ./test/lz-node.cjs --localstorage-file=_storage/local.sqlite test/%1.js > _test.log

code _test.log
:: start "" http://localhost

