import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { UserRole } from '../auth/user-role';
import {
  CreateGuestDto,
  GuestQueryDto,
  UpdateCardSentDto,
  UpdateGuestDto,
} from './guest.dto';
import { GuestsService } from './guests.service';
import { InvitationsService } from '../invitations/invitations.service';

@ApiTags('guests')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('guests')
export class GuestsController {
  constructor(
    private readonly guests: GuestsService,
    private readonly invitations: InvitationsService,
  ) {}
  @Post() create(@Body() dto: CreateGuestDto) {
    return this.invitations.register(dto);
  }
  @Get('who-categories') whoCategories() {
    return this.guests.whoCategories();
  }
  @Get() list(@Query() query: GuestQueryDto) {
    return this.guests.list(query);
  }
  @Get(':id') find(@Param('id', ParseUUIDPipe) id: string) {
    return this.guests.find(id);
  }
  @Patch(':id') update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateGuestDto,
  ) {
    return this.guests.update(id, dto);
  }
  @Patch(':id/card-sent') updateCardSent(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCardSentDto,
  ) {
    return this.guests.updateCardSent(id, dto.cardSent);
  }
  @Delete() removeAll() {
    return this.guests.removeAll();
  }
  @Delete(':id') remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.guests.remove(id);
  }
}
