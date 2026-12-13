import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { CreateGuestDto } from '../guests/guest.dto';

export class RegisterGuestDto extends CreateGuestDto {}
export class ReissueInvitationDto { @ApiProperty({ example: 'Lost printed invitation' }) @IsString() @MinLength(3) @MaxLength(200) reason!: string; }

export class ExportInvitationsDto {
  @ApiProperty({ type: [String], format: 'uuid', maxItems: 1000 })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(1000)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  invitationIds!: string[];
}
