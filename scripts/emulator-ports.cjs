// Loaded before firebase-tools (node -r) when many functions start at once.
// The Functions emulator picks a random port per worker and two workers can get
// the same one; on Windows both then listen and calls reach the wrong function.
const portfinder = require(require.resolve('portfinder', {paths: [require.resolve('firebase-tools/package.json')]}));
const free = portfinder.getPortPromise.bind(portfinder);
let next = 12000;
portfinder.getPortPromise = options => free(options?.port >= 8081 && options.port < 9081 ? {...options, port: next++} : options);
