// A stand-in for the Supabase client: records each query and answers from a queue.
// mockReply({ data, error }) sets the answer to the next query.
const queue = [];
export const queries = [];
export const invoke = jest.fn();

export const mockReply = (...replies) => queue.push(...replies);
export const reset = () => { queue.length = 0; queries.length = 0; invoke.mockReset(); };

const next = () => ({ data: null, error: null, ...queue.shift() });

function query(table) {
  const record = { table };
  queries.push(record);
  const builder = new Proxy({}, {
    get: (_, method) => {
      if (method === 'then') return (resolve) => resolve(next());
      return (...args) => { record[method] = args; return builder; };
    },
  });
  return builder;
}

export const createClient = () => ({
  from: query,
  rpc: async (name, args) => { queries.push({ rpc: name, args }); return next(); },
  functions: { invoke },
  auth: {},
});
