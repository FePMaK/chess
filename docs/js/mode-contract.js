export function assertModeContract(mode) {
    if (!mode || typeof mode !== 'object') {
      throw new Error('Mode must be an object');
    }
    const required = ['id', 'mount', 'unmount', 'onNetworkMessage'];
    for (const method of required) {
      if (typeof mode[method] !== 'function' && method !== 'id') {
        throw new Error(`Mode "${mode.id || 'unknown'}" is missing method "${method}"`);
      }
    }
    return mode;
  }