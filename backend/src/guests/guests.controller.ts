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
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { type Response } from 'express';
import * as XLSX from 'xlsx';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { UserRole } from '../auth/user-role';
import {
  CreateGuestDto,
  GuestRosterExportDto,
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
  @Get('export')
  async exportRoster(
    @Query() query: GuestRosterExportDto,
    @Res() response: Response,
  ): Promise<void> {
    const roster = await this.guests.roster(query.gender);
    const worksheet = XLSX.utils.aoa_to_sheet([
      ['S/N', 'Name', 'Gender', 'Who'],
      ...roster.map((guest, index) => [
        index + 1,
        guest.fullName,
        guest.gender ?? '',
        guest.who ?? '',
      ]),
    ]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Guests');
    const content = XLSX.write(workbook, {
      type: 'buffer',
      bookType: 'xlsx',
    }) as Buffer;
    response
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .attachment(`guest-list-${query.gender}.xlsx`)
      .send(content);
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
