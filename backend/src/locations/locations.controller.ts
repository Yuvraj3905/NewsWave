import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';
import { LocationsService } from './locations.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  ClearPublicCacheInterceptor,
  PublicCacheInterceptor,
} from '../common/public-cache';

class CreateLocationDto {
  @IsString()
  @MinLength(2)
  name: string;
}

@ApiTags('Locations')
@Controller('locations')
@UseInterceptors(ClearPublicCacheInterceptor)
export class LocationsController {
  constructor(private readonly service: LocationsService) {}

  @Get()
  @UseInterceptors(PublicCacheInterceptor)
  @ApiOperation({ summary: 'List all locations' })
  list() {
    return this.service.findAll();
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post()
  @ApiOperation({ summary: 'Create location (manager)' })
  create(@Body() dto: CreateLocationDto) {
    return this.service.create(dto.name);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Delete(':id')
  @ApiOperation({ summary: 'Delete location (manager)' })
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
