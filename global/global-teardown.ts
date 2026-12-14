import { logger } from '../utils/logger';

/** Runs once after all tests. Put data cleanup / notifications here. */
export default async function globalTeardown(): Promise<void> {
  logger.info('Test run finished.');
}
