import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsBoolean,
  IsArray,
  IsString,
  IsUUID,
  IsOptional,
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

export class ExportGroupCardsDto {
  @ApiProperty({ maxLength: 160 })
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  who!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  notSentOnly?: boolean;
}
