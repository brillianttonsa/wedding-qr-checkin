import { Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/jwt.strategy';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../auth/user-role';
import { NeonSyncService } from './neon-sync.service';

@ApiTags('neon-sync')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('neon-sync')
export class NeonSyncController {
  constructor(private readonly syncService: NeonSyncService) {}

  @Post('check-ins')
  syncCheckIns(@CurrentUser() user: AuthenticatedUser) {
    return this.syncService.syncConfirmed(user.id);
  }
}
