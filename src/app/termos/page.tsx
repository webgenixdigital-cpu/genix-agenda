import Link from "next/link";
import { LegalPage } from "@/components/legal-page";
import { LEGAL } from "@/lib/legal";
import { FREE_DAYS, FREE_LINK_GRACE_DAYS, REFERRAL_TEXT } from "@/content/planos";

export const metadata = { title: "Termos de Uso | Genix Agenda" };

// MODELO: revise com um advogado antes de vender em escala.
export default function TermosPage() {
  return (
    <LegalPage title="Termos de Uso" updatedAt={LEGAL.termosAtualizadoEm}>
      <section>
        <h2>1. O que é o serviço</h2>
        <p>
          O {LEGAL.produto} é um software online da {LEGAL.nomeFantasia} (“Genix”, “nós”) para profissionais e
          estabelecimentos que atendem com hora marcada (“Profissional”, “você”). Com ele, você organiza agenda, clientes,
          equipe e financeiro, divulga seu espaço em um link próprio e, conforme o plano, recebe agendamentos online de seus
          clientes (“Clientes Finais”).
        </p>
        <p>Ao criar uma conta ou usar o serviço, você concorda com estes Termos e com a <Link href="/privacidade" className="underline">Política de Privacidade</Link>.</p>
      </section>

      <section>
        <h2>2. Conta e acesso</h2>
        <ul>
          <li>Você deve ter pelo menos 18 anos e fornecer informações verdadeiras, incluindo um e-mail válido. Podemos pedir a confirmação desse e-mail, que também é usado para recuperar a senha.</li>
          <li>Você é responsável por manter sua senha em sigilo e por todas as ações realizadas na sua conta.</li>
          <li>Cada conta corresponde a um estabelecimento, e cada login dá acesso a um único estabelecimento.</li>
          <li>Conforme o plano, o titular pode liberar acessos para a recepção e para os profissionais da equipe. O titular escolhe quem recebe acesso e responde pelo uso feito por essas pessoas. Se o plano mudar para um que não inclua esses acessos, eles ficam pausados, sem serem apagados.</li>
        </ul>
      </section>

      <section>
        <h2>3. Planos, período grátis e pagamento</h2>
        <ul>
          <li><strong>Período grátis:</strong> toda conta nova recebe {FREE_DAYS} dias grátis contados do cadastro, sem cadastro de cartão, com as funções do plano Equipe liberadas desde o início, inclusive a Nix Assistente, dentro do limite de uso por dia do período grátis. Os adicionais contratados à parte não fazem parte do período grátis. Contas criadas sob regras anteriores mantêm o prazo informado no painel, em Assinatura.</li>
          <li><strong>Fim do período grátis:</strong> sem assinatura, o painel fica disponível só para consulta: é possível ver a agenda, os clientes e o histórico e cancelar horários, mas não criar, editar, remarcar ou concluir agendamentos nem cadastrar ou editar clientes, até a contratação de um plano pago. O link público continua no ar em modo consulta por mais {FREE_LINK_GRACE_DAYS} dias e depois é desligado. Nenhum dado é apagado por causa do fim do prazo.</li>
          <li><strong>Assinatura durante o período grátis:</strong> o plano contratado começa na data da assinatura, com a primeira cobrança vencendo nesse dia. Confirmado o pagamento, o período grátis restante é encerrado.</li>
          <li><strong>Planos pagos (Básico, Profissional e Equipe):</strong> os recursos, os limites e o número de profissionais incluídos em cada plano são os informados na página de planos e no painel, em Assinatura. A cobrança é mensal ou anual, pelos valores vigentes no momento da contratação.</li>
          <li><strong>Vitrine e agendamento online:</strong> a vitrine com agendamento online pelo cliente, a confirmação automática, a presença no diretório de espaços e o pedido de avaliação no Google fazem parte dos planos Profissional e Equipe (e do período grátis). Nos planos Grátis e Básico, o link do estabelecimento funciona como cartão de visita, com serviços, preços, endereço, horários, avaliações já recebidas e botão para contato pelo WhatsApp, sem agendamento online. Agendamentos já marcados antes de uma mudança de plano continuam válidos.</li>
          <li><strong>Profissional adicional:</strong> nos planos que permitem, cada profissional ativo além dos incluídos tem um valor extra, informado no painel. No plano mensal, o valor entra na assinatura; no anual, é cobrado de forma proporcional ao tempo que falta e passa a compor a renovação. Se a cobrança proporcional não for paga, novas ativações ficam bloqueadas e, depois de 15 dias do vencimento, os profissionais adicionais não pagos deixam de aparecer no agendamento online.</li>
          <li><strong>Forma de pagamento e renovação:</strong> os pagamentos são feitos por Pix ou cartão de crédito e processados por empresa parceira de meios de pagamento. A renovação é automática ao fim de cada período, até o cancelamento.</li>
          <li><strong>Troca de plano:</strong> a mudança para um plano maior vale na hora no ciclo mensal, com o novo valor a partir da próxima cobrança; no ciclo anual, pode haver cobrança proporcional da diferença, e o novo plano começa quando ela é paga. A mudança para um plano menor vale a partir da próxima renovação. Perto do vencimento, quando houver oferta do plano anual, a mudança do mensal para o anual pode ser feita no painel e vale a partir do pagamento da anuidade, que cancela a mensalidade em aberto. Para mudar do anual para o mensal, é preciso cancelar e assinar de novo.</li>
          <li><strong>Preços promocionais:</strong> quando houver preço de lançamento ou desconto, valem o prazo e as condições mostrados na contratação e no painel, em Assinatura. O preço de lançamento anunciado como travado é mantido enquanto a assinatura continuar ativa.</li>
          <li><strong>Reajustes:</strong> alterações de preço serão comunicadas com antecedência e só valem para o período seguinte, respeitadas as condições promocionais já contratadas.</li>
          <li><strong>Falta de pagamento:</strong> o painel avisa o titular a partir de 3 dias antes do vencimento, com a data e o valor da renovação. Se ela não for paga até a data de vencimento, a partir do dia seguinte o painel fica bloqueado, o agendamento online e as mensagens automáticas são interrompidos e o link público fica em modo consulta por 7 dias, podendo ser desligado depois, até a regularização. O acesso à tela de Assinatura continua disponível para pagar, trocar ou cancelar. Confirmado o pagamento, tudo volta a funcionar. Nenhum dado é apagado por esse motivo.</li>
          <li>
            <strong>Indique e ganhe:</strong> cada conta tem um link de indicação. Quando um espaço novo, cadastrado por esse link,
            paga a primeira cobrança de um plano pago, quem indicou ganha um crédito na própria assinatura. Regras:
            <ul>
              <li>{REFERRAL_TEXT.howMuch}</li>
              <li>o crédito reduz o valor da próxima cobrança de quem indicou (no plano anual, a renovação);</li>
              <li>{REFERRAL_TEXT.fullMonth}</li>
              <li>se a próxima cobrança ainda não foi gerada, o crédito fica guardado e é aplicado quando ela for gerada. Cada cobrança recebe no máximo 1 crédito; os demais ficam para as cobranças seguintes;</li>
              <li>a indicação só vale no cadastro da conta nova e não pode ser feita depois;</li>
              <li>cada espaço indicado gera no máximo 1 prêmio, mesmo que cancele e assine de novo;</li>
              <li>não há limite de indicações. Vários prêmios se acumulam e são usados em sequência;</li>
              <li>para quem ainda não tem assinatura paga, os prêmios ficam guardados e são usados após o pagamento da primeira assinatura;</li>
              <li>não vale indicar a si mesmo (mesmo dono, e-mail, WhatsApp ou CPF/CNPJ);</li>
              <li>se a primeira cobrança do espaço indicado for estornada ou cancelada antes do uso, o prêmio é cancelado;</li>
              <li>o prêmio é desconto na assinatura, não pode ser trocado por dinheiro e não muda a data final de descontos promocionais em vigor;</li>
              <li>prêmios gerados antes desta regra continuam valendo 1 mês grátis.</li>
            </ul>
          </li>
        </ul>
      </section>

      <section>
        <h2>4. Cancelamento e direito de arrependimento</h2>
        <ul>
          <li>Você pode cancelar a assinatura a qualquer momento, no painel, em Assinatura. O acesso ao plano pago continua até o fim do período já pago. Depois, o painel fica só para consulta e o link público pode ser desligado, sem que os dados sejam apagados.</li>
          <li>Nos termos do Código de Defesa do Consumidor, quando aplicável, você pode desistir da contratação em até 7 dias, com devolução do valor pago. Basta pedir pelo e-mail {LEGAL.emailContato}. Com a devolução, o acesso pago correspondente é encerrado.</li>
          <li>Fora dessa hipótese, não há reembolso proporcional de períodos já iniciados, salvo previsão legal.</li>
          <li>Os adicionais contratados à parte, como a Nix atendente, têm assinatura própria e precisam ser cancelados separadamente.</li>
        </ul>
      </section>

      <section>
        <h2>5. Suas responsabilidades</h2>
        <ul>
          <li>Você é responsável pelo conteúdo publicado na sua vitrine (textos, preços, imagens, serviços) e por ter os direitos de uso das imagens.</li>
          <li>Você é responsável pela prestação dos seus serviços aos Clientes Finais, incluindo preços, qualidade, atendimento, cancelamentos e reembolsos entre você e eles.</li>
          <li>Você é o controlador dos dados pessoais dos seus Clientes Finais e deve tratá-los conforme a Lei Geral de Proteção de Dados (LGPD), usando-os apenas para fins relacionados ao atendimento.</li>
          <li>Ao pedir avaliações no Google, você deve seguir as regras do Google, que não permitem oferecer vantagens em troca de avaliação nem pedir só a clientes satisfeitos.</li>
          <li>Os relatórios, as margens e os preços sugeridos pelo sistema dependem dos dados que você informa. São um apoio à gestão e não substituem a orientação do seu contador.</li>
          <li>O {LEGAL.produto} não é destinado ao registro de prontuários ou informações clínicas. Não insira dados de saúde dos clientes no sistema.</li>
        </ul>
      </section>

      <section>
        <h2>6. Mensagens por WhatsApp</h2>
        <ul>
          <li>As mensagens enviadas pelo seu WhatsApp a partir do sistema, manuais ou automáticas, são de sua responsabilidade e devem respeitar as regras do WhatsApp e a vontade dos clientes de recebê-las.</li>
          <li>O envio automático (confirmação, lembretes e aniversário) está disponível nos planos Profissional e Equipe e depende de ativação pela Genix. Ele usa uma integração não oficial: o WhatsApp pode bloquear o número conectado, temporária ou definitivamente. Por isso, pedimos o seu aceite antes de ligar o recurso e recomendamos um número dedicado ao atendimento.</li>
          <li>Os envios seguem limites de horário e de quantidade, e uma mensagem pode atrasar ou não sair. Confira na agenda os atendimentos importantes.</li>
        </ul>
      </section>

      <section>
        <h2>7. Nix, a assistente de inteligência artificial</h2>
        <ul>
          <li><strong>No painel:</strong> a Nix tira dúvidas e consulta dados do seu espaço no plano Profissional. No plano Equipe, também prepara ações, como agendar ou registrar um pagamento, e pode atender por comando de voz. Há limites de uso, e a Nix pode ficar em pausa até eles serem renovados.</li>
          <li><strong>Confirmação:</strong> a Nix só propõe as ações. Nada é gravado sem a confirmação do titular na tela, e quem confirma responde pela ação.</li>
          <li><strong>Respostas:</strong> por usar inteligência artificial, a Nix pode errar. Confira as informações importantes antes de decidir com base nelas.</li>
          <li>
            <strong>Nix atendente (adicional):</strong> atende os visitantes da sua página, com base nos dados públicos do espaço, e monta pedidos de agendamento. Regras:
            <ul>
              <li>pode ser contratada por quem tem um plano pago (Básico, Profissional ou Equipe), com assinatura própria, mensal e no cartão de crédito, pelo valor mostrado na contratação;</li>
              <li>todo pedido feito com ela chega aguardando a sua confirmação. Até lá, o horário não está confirmado para o cliente;</li>
              <li>o uso de cada mês da assinatura é limitado. Quando ele acaba, a Nix para de atender e volta na renovação ou com a compra de uma recarga avulsa, por Pix ou cartão;</li>
              <li>com a mensalidade dela em aberto ou sem um plano pago ativo, a Nix atendente para de atender;</li>
              <li>desligar a Nix atendente nas configurações não cancela a cobrança. Ao cancelar, ela atende até o fim do mês já pago, enquanto houver um plano pago ativo;</li>
              <li>você é responsável por manter corretos os serviços, os preços e os horários que ela informa.</li>
            </ul>
          </li>
          <li>O tratamento de dados pela Nix está descrito na <Link href="/privacidade" className="underline">Política de Privacidade</Link>.</li>
        </ul>
      </section>

      <section>
        <h2>8. Usos proibidos</h2>
        <ul>
          <li>Publicar conteúdo ilegal, enganoso, ofensivo ou que viole direitos de terceiros.</li>
          <li>Tentar acessar dados de outros estabelecimentos, burlar limites dos planos ou prejudicar o funcionamento do serviço.</li>
          <li>Usar o serviço para envio de mensagens em massa não solicitadas (spam).</li>
        </ul>
        <p>Em caso de violação, poderemos suspender ou encerrar a conta, mediante aviso quando possível.</p>
      </section>

      <section>
        <h2>9. Disponibilidade e limitação de responsabilidade</h2>
        <ul>
          <li>Trabalhamos para manter o serviço disponível e seguro, mas podem ocorrer interrupções para manutenção ou por falhas de terceiros (hospedagem, internet, provedores de mensagens, pagamentos e inteligência artificial).</li>
          <li>Não nos responsabilizamos por perdas indiretas, lucros cessantes ou por atos de Clientes Finais (como faltas a agendamentos).</li>
          <li>Recomendamos que você mantenha controle próprio das informações essenciais do seu negócio.</li>
        </ul>
      </section>

      <section>
        <h2>10. Propriedade intelectual</h2>
        <p>
          O software, a marca {LEGAL.produto} e os materiais do serviço pertencem à Genix. O conteúdo que você publica continua sendo seu;
          você nos autoriza a exibi-lo na sua vitrine e no diretório do {LEGAL.produto} enquanto a vitrine estiver publicada.
        </p>
      </section>

      <section>
        <h2>11. Encerramento da conta</h2>
        <p>
          Você pode pedir o encerramento da conta pelo e-mail {LEGAL.emailContato}. Os dados serão tratados conforme a
          Política de Privacidade, respeitados os prazos legais de guarda.
        </p>
      </section>

      <section>
        <h2>12. Alterações e foro</h2>
        <p>
          Podemos atualizar estes Termos. Mudanças relevantes serão avisadas no painel ou por e-mail. Fica eleito o foro de {LEGAL.foro},
          ressalvado o direito do consumidor de propor ação no foro do seu domicílio.
        </p>
        <p>Dúvidas: <a href={`mailto:${LEGAL.emailContato}`} className="underline">{LEGAL.emailContato}</a>.</p>
      </section>
    </LegalPage>
  );
}
