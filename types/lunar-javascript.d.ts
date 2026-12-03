declare module "lunar-javascript" {
  export class Solar {
    static fromYmd(year: number, month: number, day: number): Solar;
    getLunar(): Lunar;
    getFestivals(): string[];
  }

  export class Lunar {
    getMonth(): number;
    getDay(): number;
    getFestivals(): string[];
    getOtherFestivals(): string[];
    getJieQi(): string;
    getYearInGanZhi(): string;
    getYearShengXiao(): string;
  }
}
