import { Module } from '@nestjs/common';
import { CheckInsModule } from '../check-ins/check-ins.module';
import { NeonSyncController } from './neon-sync.controller';
import { NeonSyncService } from './neon-sync.service';

@Module({
  imports: [CheckInsModule],
  controllers: [NeonSyncController],
  providers: [NeonSyncService],
})
export class NeonSyncModule {}
