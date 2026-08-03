import { combineLatestHandler } from './combine-latest';
import { filterHandler } from './filter';
import { mapHandler } from './map';
import { registerHandlers } from './registry';
import { takeHandler } from './take';
import { takeUntilHandler } from './take-until';
import { zipHandler } from './zip';

registerHandlers({
  map: mapHandler,
  filter: filterHandler,
  take: takeHandler,
  takeUntil: takeUntilHandler,
  zip: zipHandler,
  combineLatest: combineLatestHandler,
});

export { getHandler } from './registry';
