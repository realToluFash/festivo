Pod::Spec.new do |s|
  s.name           = 'TicketPrint'
  s.version        = '0.0.0'
  s.summary        = 'Printed tickets at the Pass, by hand and to an AirPrint printer chosen once (sc-4018).'
  s.author         = 'Soirely'
  s.homepage       = 'https://soirely.com'
  s.license        = { :type => 'UNLICENSED' }
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.swift'
end
