import { filterHandler } from './filter';
import { mapHandler } from './map';
import { registerHandlers } from './registry';
import { takeHandler } from './take';

registerHandlers({ map: mapHandler, filter: filterHandler, take: takeHandler });

export { getHandler } from './registry';
