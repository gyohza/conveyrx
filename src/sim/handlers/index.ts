import { combineLatestHandler } from './combine-latest';
import { debounceTimeHandler } from './debounce-time';
import { filterHandler } from './filter';
import { mapHandler } from './map';
import { registerHandlers } from './registry';
import { takeHandler } from './take';
import { zipHandler } from './zip';

registerHandlers({
  map: mapHandler,
  filter: filterHandler,
  take: takeHandler,
  zip: zipHandler,
  combineLatest: combineLatestHandler,
  debounceTime: debounceTimeHandler,
});

export { getHandler } from './registry';
