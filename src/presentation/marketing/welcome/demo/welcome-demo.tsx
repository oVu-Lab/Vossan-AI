export { DemoConsole, type ConsoleTabId, default } from './DemoConsole';

import { demoSession } from './engine/demoSession';
import { publishTotal } from './progress';

demoSession.subscribe(() => publishTotal(demoSession.getState().totalXp));
