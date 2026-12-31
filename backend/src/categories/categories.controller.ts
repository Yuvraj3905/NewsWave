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
import { CategoriesService } from './categories.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  ClearPublicCacheInterceptor,
  PublicCacheInterceptor,
} from '../common/public-cache';

class CreateCategoryDto {
  @IsString()
  @MinLength(2)
  name: string;
}

@ApiTags('Categories')
@Controller('categories')
@UseInterceptors(ClearPublicCacheInterceptor)
export class CategoriesController {
  constructor(private readonly service: CategoriesService) {}

  @Get()
  @UseInterceptors(PublicCacheInterceptor)
  @ApiOperation({ summary: 'List all categories' })
  list() {
    return this.service.findAll();
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post()
  @ApiOperation({ summary: 'Create category (manager)' })
  create(@Body() dto: CreateCategoryDto) {
    return this.service.create(dto.name);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Delete(':id')
  @ApiOperation({ summary: 'Delete category (manager)' })
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
