import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ALGORITHMS, byTopic, TOPICS } from '../algorithms/registry';

@Component({
  selector: 'kv-home',
  imports: [RouterLink],
  template: `
    <section class="hero">
      <h1>Kriptografiya algoritmlari, qadamma-qadam yechim bilan</h1>
      <p>Algoritmni tanlang, o‘z qiymatlaringizni kiriting va hisoblashning har bir qadamini formula, jadval va bitlar darajasida kuzating.
        Natijalar FIPS-197, GOST R 34.12-2015, FIPS 180-4 va NIST SP 800-22 dagi rasmiy test vektorlari bilan tekshirilgan.</p>
      <span class="hero-eq">C = Mᵉ mod n</span>
      <div class="stats"><span><b>{{ topicsWithAlgos }}</b>mavzu</span><span><b>{{ total }}</b>algoritm</span><span><b>←&nbsp;→</b>klaviatura bilan qadamlar</span></div>
    </section>
    <ol class="syllabus">
      @for (t of topics; track t.n) {
        @let list = algos(t.n);
        <li>
          <span class="n">{{ t.n }}</span>
          <div>
            <h2 [class.muted]="!list.length">{{ t.title }}</h2>
            @if (list.length) {
              <ul>
                @for (a of list; track a.id) {
                  <li><a [routerLink]="['/algo', a.id]">{{ a.name }}<small>{{ a.short }}</small></a></li>
                }
              </ul>
            } @else {
              <p class="soon">Bu mavzu bo‘yicha algoritm hali qo‘shilmagan.</p>
            }
          </div>
        </li>
      }
    </ol>
  `,
})
export class HomePage {
  topics = TOPICS;
  total = ALGORITHMS.length;
  topicsWithAlgos = TOPICS.filter((t) => byTopic(t.n).length).length;
  algos = byTopic;
}
