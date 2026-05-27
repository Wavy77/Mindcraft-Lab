import { io } from 'socket.io-client';
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';

const argv = yargs(hideBin(process.argv))
    .usage('Usage: node send_agent_message.js --agent andy --message \'!goToPlayer("Piderise", 2)\'')
    .option('agent', {
        alias: 'a',
        type: 'string',
        demandOption: true,
        describe: 'Agent name, for example "andy".',
    })
    .option('message', {
        alias: 'm',
        type: 'string',
        demandOption: true,
        describe: 'Message to send to the agent. Use a raw !command for deterministic execution.',
    })
    .option('from', {
        alias: 'f',
        type: 'string',
        default: 'ADMIN',
        describe: 'Sender name shown to the agent.',
    })
    .option('port', {
        alias: 'p',
        type: 'number',
        default: 8080,
        describe: 'MindServer port.',
    })
    .option('waitMs', {
        alias: 'w',
        type: 'number',
        default: 4000,
        describe: 'How long to wait for bot-output after sending the message.',
    })
    .help()
    .alias('help', 'h')
    .parse();

const socket = io(`http://localhost:${argv.port}`, {
    reconnection: false,
    timeout: 5000,
    autoConnect: false,
});

let statusesSeen = false;
let sent = false;
let sawOutput = false;

socket.on('connect', () => {
    // Wait for the initial agents-status broadcast so we can fail fast
    // if the target agent is missing or offline.
});

socket.on('agents-status', (agents) => {
    if (statusesSeen) return;
    statusesSeen = true;

    const target = agents.find((agent) => agent.name === argv.agent);
    if (!target) {
        console.error(`Agent "${argv.agent}" was not found on MindServer port ${argv.port}.`);
        socket.disconnect();
        process.exit(1);
    }

    if (!target.socket_connected) {
        console.error(`Agent "${argv.agent}" exists but its process is not connected to MindServer.`);
        socket.disconnect();
        process.exit(1);
    }

    sent = true;
    socket.emit('send-message', argv.agent, {
        from: argv.from,
        message: argv.message,
    });

    console.log(`Sent message to ${argv.agent}: ${argv.message}`);
    setTimeout(() => {
        if (!sawOutput) {
            console.log(`No bot-output received from ${argv.agent} within ${argv.waitMs}ms.`);
        }
        socket.disconnect();
        process.exit(0);
    }, argv.waitMs);
});

socket.on('bot-output', (agentName, message) => {
    if (!sent || agentName !== argv.agent) return;
    sawOutput = true;
    console.log(`[${agentName}] ${message}`);
});

socket.on('connect_error', (error) => {
    console.error(`Failed to connect to MindServer on port ${argv.port}: ${error.message}`);
    process.exit(1);
});

setTimeout(() => {
    if (!statusesSeen) {
        console.error(`Timed out waiting for agent status from MindServer on port ${argv.port}.`);
        socket.disconnect();
        process.exit(1);
    }
}, 5000);

socket.connect();
