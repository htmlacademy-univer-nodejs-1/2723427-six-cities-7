import { Expose, Transform } from 'class-transformer';
import { IsInt, Length, Max, Min } from 'class-validator';

export class CreateCommentRequestDto {
  @Expose()
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @Length(5, 1024)
  public text!: string;

  @Expose()
  @IsInt()
  @Min(1)
  @Max(5)
  public rating!: number;
}

export interface CreateCommentDto extends CreateCommentRequestDto {
  offerId: string;
  authorId: string;
}
