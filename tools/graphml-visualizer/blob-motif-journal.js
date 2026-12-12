import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const SCHEMA = 'andy_graph_analysis_v1';
const jsonLine = row => `${JSON.stringify({ schema: SCHEMA, ...row })}\n`;

export function createBlobMotifJournal(directory, mode, startedAtMs) {
  const timestamp = new Date(startedAtMs).toISOString().replaceAll(':', '-');
  const fileName = `graph_${mode}_${timestamp}_${randomUUID()}.jsonl`;
  const target = path.join(directory, fileName);
  let savedFrames = 0, closed = false, end, error = '';

  function failed(problem) {
    error = 'Could not save the graph session to short-term memory.';
    console.warn(`[graph analysis] ${fileName}: ${problem.message}`);
  }

  return {
    status(active) {
      return { fileName: savedFrames ? fileName : null, savedFrames, pending: active || Boolean(end && !closed), error };
    },
    end(reason, endedAtMs) { end = { reason, endedAtMs }; },
    get ending() { return Boolean(end); },
    // The analysis loop waits for each asynchronous append before admitting a new job.
    async append(frame) {
      if (error || closed) return;
      try {
        const record = jsonLine({ type: 'graph.analyzed', frame: savedFrames + 1, ...frame });
        if (savedFrames) await appendFile(target, record);
        else {
          await mkdir(directory, { recursive: true });
          const header = jsonLine({ type: 'session.started', mode, startedAtMs });
          await writeFile(target, header + record, { flag: 'wx', mode: 0o600 });
        }
        savedFrames++;
      } catch (problem) {
        failed(problem);
      }
    },
    async finish() {
      try {
        if (savedFrames && !error) await appendFile(target, jsonLine({ type: 'session.ended', ...end, savedFrames }));
      } catch (problem) {
        failed(problem);
      } finally {
        closed = true;
      }
    }
  };
}
