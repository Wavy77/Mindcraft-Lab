import { writeFileSync, readFileSync, mkdirSync, existsSync, appendFileSync } from 'fs';
import path from 'path';
import { NPCData } from './npc/data.js';
import settings from './settings.js';
import { refreshStaticMemoryGraphAsset } from '../mindcraft/memory_visualizer.js';
import { botLogDirectory } from '../utils/log_paths.js';


export class History {
    constructor(agent) {
        this.agent = agent;
        this.name = agent.name;
        this.memory_fp = `./bots/${this.name}/memory.json`;
        this.full_history_fp = undefined;
        this.chat_log_fp = undefined;
        this.short_term_memory_fp = undefined;

        mkdirSync(`./bots/${this.name}/histories`, { recursive: true });
        mkdirSync(botLogDirectory(this.name, 'instruction'), { recursive: true });
        mkdirSync(botLogDirectory(this.name, 'other'), { recursive: true });
        mkdirSync(botLogDirectory(this.name, 'functional'), { recursive: true });
        mkdirSync(botLogDirectory(this.name, 'spatial'), { recursive: true });
        mkdirSync(`./bots/${this.name}/short-term-memory`, { recursive: true });

        this.turns = [];

        // Natural language memory as a summary of recent messages + previous memory
        this.memory = '';

        // Maximum number of messages to keep in context before saving chunk to memory
        this.max_messages = settings.max_messages;

        // Number of messages to remove from current history and save into memory
        this.summary_chunk_size = 5; 
        // chunking reduces expensive calls to promptMemSaving and appendFullHistory
        // and improves the quality of the memory summary
    }

    getHistory() { // expects an Examples object
        return JSON.parse(JSON.stringify(this.turns));
    }

    async summarizeMemories(turns) {
        console.log("Storing memories...");
        this.memory = await this.agent.prompter.promptMemSaving(turns);

        if (this.memory.length > 500) {
            this.memory = this.memory.slice(0, 500);
            this.memory += '...(Memory truncated to 500 chars. Compress it more next time)';
        }

        console.log("Memory updated to: ", this.memory);
    }

    async appendFullHistory(to_store) {
        if (this.full_history_fp === undefined) {
            const string_timestamp = new Date().toLocaleString().replace(/[/:]/g, '-').replace(/ /g, '').replace(/,/g, '_');
            this.full_history_fp = `./bots/${this.name}/histories/${string_timestamp}.json`;
            writeFileSync(this.full_history_fp, '[]', 'utf8');
        }
        try {
            const data = readFileSync(this.full_history_fp, 'utf8');
            let full_history = JSON.parse(data);
            full_history.push(...to_store);
            writeFileSync(this.full_history_fp, JSON.stringify(full_history, null, 4), 'utf8');
        } catch (err) {
            console.error(`Error reading ${this.name}'s full history file: ${err.message}`);
        }
    }

    getChatLogFilePath() {
        if (this.chat_log_fp === undefined) {
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            this.chat_log_fp = path.join(botLogDirectory(this.name, 'other'), `chat_${timestamp}.txt`);
            writeFileSync(this.chat_log_fp, '', 'utf8');
        }
        return this.chat_log_fp;
    }

    getShortTermMemoryFilePath() {
        if (this.short_term_memory_fp === undefined) {
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            this.short_term_memory_fp = `./bots/${this.name}/short-term-memory/session_${timestamp}.txt`;
            writeFileSync(this.short_term_memory_fp, '', 'utf8');
        }
        return this.short_term_memory_fp;
    }

    appendShortTermMemoryLine(content) {
        const line = typeof content === 'string' ? content.trim() : String(content ?? '').trim();
        if (!line.startsWith('ACTION ')) {
            return;
        }
        appendFileSync(this.getShortTermMemoryFilePath(), `${line}\n`, 'utf8');
    }

    appendChatLog(content, { direction='CHAT', source=null, target=null, tag='chat' } = {}) {
        const segments = [`[${direction}]`];
        if (tag) {
            segments.push(`[${tag}]`);
        }
        if (source) {
            segments.push(`${source} ->`);
        }
        if (target) {
            segments.push(`${target}:`);
        }

        const line = `${segments.join(' ')} ${content}\n`;
        appendFileSync(this.getChatLogFilePath(), line, 'utf8');
    }

    appendRawChatLogLine(content) {
        const line = typeof content === 'string' ? content : String(content ?? '');
        appendFileSync(this.getChatLogFilePath(), `${line}\n`, 'utf8');
        this.appendShortTermMemoryLine(line);
    }

    async add(name, content) {
        let role = 'assistant';
        if (name === 'system') {
            role = 'system';
        }
        else if (name !== this.name) {
            role = 'user';
            content = `${name}: ${content}`;
        }
        this.turns.push({role, content});

        if (this.turns.length >= this.max_messages) {
            let chunk = this.turns.splice(0, this.summary_chunk_size);
            while (this.turns.length > 0 && this.turns[0].role === 'assistant')
                chunk.push(this.turns.shift()); // remove until turns starts with system/user message

            await this.summarizeMemories(chunk);
            await this.appendFullHistory(chunk);
        }
    }

    async save() {
        try {
            const data = {
                memory: this.memory,
                turns: this.turns,
                self_prompting_state: this.agent.self_prompter.state,
                self_prompt: this.agent.self_prompter.isStopped() ? null : this.agent.self_prompter.prompt,
                taskStart: this.agent.task.taskStartTime,
                last_sender: this.agent.last_sender
            };
            writeFileSync(this.memory_fp, JSON.stringify(data, null, 2));
            try {
                refreshStaticMemoryGraphAsset();
            } catch (snapshotError) {
                console.warn('Failed to refresh static memory graph asset:', snapshotError.message);
            }
            console.log('Saved memory to:', this.memory_fp);
        } catch (error) {
            console.error('Failed to save history:', error);
            throw error;
        }
    }

    load() {
        try {
            if (!existsSync(this.memory_fp)) {
                console.log('No memory file found.');
                return null;
            }
            const data = JSON.parse(readFileSync(this.memory_fp, 'utf8'));
            this.memory = data.memory || '';
            this.turns = data.turns || [];
            console.log('Loaded memory:', this.memory);
            return data;
        } catch (error) {
            console.error('Failed to load history:', error);
            throw error;
        }
    }

    clear() {
        this.turns = [];
        this.memory = '';
    }
}
